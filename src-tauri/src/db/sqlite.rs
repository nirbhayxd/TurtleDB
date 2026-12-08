use anyhow::Result;
use sqlx::{Row, SqlitePool};
use crate::model::{Column, Table};

pub async fn introspect(pool: &SqlitePool) -> Result<Vec<Table>> {
    let names: Vec<String> = sqlx::query_scalar(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .fetch_all(pool)
    .await?;

    let mut tables = Vec::with_capacity(names.len());
    for name in names {
        let escaped = name.replace('\'', "''");
        let rows = sqlx::query(&format!("PRAGMA table_info('{escaped}')"))
            .fetch_all(pool)
            .await?;

        let columns = rows
            .iter()
            .map(|r| {
                let notnull: i64 = r.try_get("notnull").unwrap_or(0);
                let pk: i64 = r.try_get("pk").unwrap_or(0);
                let ty: String = r.try_get("type").unwrap_or_default();
                Column {
                    name: r.try_get("name").unwrap_or_default(),
                    data_type: ty.clone(),
                    nullable: notnull == 0 && pk == 0,
                    is_primary_key: pk > 0,
                    is_auto_increment: pk > 0 && ty.to_uppercase().contains("INT"),
                    max_length: None,
                    default_value: r.try_get::<Option<String>, _>("dflt_value").unwrap_or(None),
                }
            })
            .collect();

        tables.push(Table { schema: None, name, columns });
    }
    Ok(tables)
}
