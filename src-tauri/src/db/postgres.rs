use anyhow::Result;
use sqlx::{PgPool, Row};
use std::collections::HashMap;
use crate::model::{Column, Table};

pub async fn introspect(pool: &PgPool) -> Result<Vec<Table>> {
    let rows = sqlx::query(
        "SELECT 
            c.table_schema,
            c.table_name,
            c.column_name,
            c.data_type,
            c.is_nullable,
            c.column_default,
            CAST(c.character_maximum_length AS BIGINT) as character_maximum_length,
            CASE WHEN pk.column_name IS NOT NULL THEN true ELSE false END as is_primary_key
         FROM information_schema.columns c
         LEFT JOIN (
            SELECT kcu.table_schema, kcu.table_name, kcu.column_name
            FROM information_schema.table_constraints tc
            JOIN information_schema.key_column_usage kcu
              ON tc.constraint_name = kcu.constraint_name
             AND tc.table_schema = kcu.table_schema
            WHERE tc.constraint_type = 'PRIMARY KEY'
         ) pk ON c.table_schema = pk.table_schema 
             AND c.table_name = pk.table_name 
             AND c.column_name = pk.column_name
         WHERE c.table_schema NOT IN ('pg_catalog', 'information_schema')
         ORDER BY c.table_schema, c.table_name, c.ordinal_position"
    )
    .fetch_all(pool)
    .await?;

    let mut tables_map: HashMap<(String, String), Vec<Column>> = HashMap::new();

    for row in rows {
        let schema: String = row.get("table_schema");
        let table_name: String = row.get("table_name");
        
        let default_val: Option<String> = row.get("column_default");
        let is_auto_increment = default_val.as_deref().unwrap_or("").starts_with("nextval(");
        
        let is_primary_key: bool = row.get("is_primary_key");
        let is_nullable: String = row.get("is_nullable");
        
        let col = Column {
            name: row.get("column_name"),
            data_type: row.get("data_type"),
            nullable: is_nullable == "YES",
            is_primary_key,
            is_auto_increment,
            max_length: row.get("character_maximum_length"),
            default_value: default_val,
        };

        tables_map
            .entry((schema, table_name))
            .or_insert_with(Vec::new)
            .push(col);
    }

    let mut tables = Vec::new();
    for ((schema, name), columns) in tables_map {
        tables.push(Table {
            schema: Some(schema),
            name,
            columns,
        });
    }

    tables.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(tables)
}
