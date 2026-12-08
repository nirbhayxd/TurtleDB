use anyhow::Result;
use sqlx::{MySqlPool, Row};
use std::collections::HashMap;
use crate::model::{Column, Table};

pub async fn introspect(pool: &MySqlPool) -> Result<Vec<Table>> {
    let rows = sqlx::query(
        "SELECT 
            table_schema,
            table_name,
            column_name,
            data_type,
            is_nullable,
            column_default,
            character_maximum_length,
            column_key,
            extra
         FROM information_schema.columns
         WHERE table_schema NOT IN ('information_schema', 'performance_schema', 'mysql', 'sys')
         ORDER BY table_schema, table_name, ordinal_position"
    )
    .fetch_all(pool)
    .await?;

    let mut tables_map: HashMap<(String, String), Vec<Column>> = HashMap::new();

    for row in rows {
        let schema: String = row.get("table_schema");
        let table_name: String = row.get("table_name");
        
        let column_key: String = row.get("column_key");
        let extra: String = row.get("extra");
        
        let col = Column {
            name: row.get("column_name"),
            data_type: row.get("data_type"),
            nullable: row.get::<String, _>("is_nullable") == "YES",
            is_primary_key: column_key == "PRI",
            is_auto_increment: extra.contains("auto_increment"),
            max_length: row.get("character_maximum_length"),
            default_value: row.get("column_default"),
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
