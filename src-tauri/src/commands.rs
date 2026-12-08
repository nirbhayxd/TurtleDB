use std::collections::HashMap;
use std::sync::Mutex;
use tauri::State;
use crate::db::Db;
use crate::model::{ConnectionConfig, Table};

pub struct AppState(pub Mutex<HashMap<String, Db>>);

#[tauri::command]
pub async fn connect(
    state: State<'_, AppState>,
    config: ConnectionConfig,
) -> Result<Vec<Table>, String> {
    let db = Db::connect(&config).await.map_err(|e| e.to_string())?;
    let tables = db.introspect().await.map_err(|e| e.to_string())?;
    
    state.0.lock().unwrap().insert(format!("{config:?}"), db);
    Ok(tables)
}

#[tauri::command]
pub async fn execute_sql(
    state: State<'_, AppState>,
    config: ConnectionConfig,
    query: String,
) -> Result<u64, String> {
    let key = format!("{config:?}");
    let maybe_db = {
        let db_lock = state.0.lock().unwrap();
        if let Some(db) = db_lock.get(&key) {
            match db {
                Db::Sqlite(p) => Some(Db::Sqlite(p.clone())),
                Db::Postgres(p) => Some(Db::Postgres(p.clone())),
                Db::MySql(p) => Some(Db::MySql(p.clone())),
            }
        } else { None }
    };

    if let Some(db) = maybe_db {
        let result: Result<u64, String> = match db {
            Db::Sqlite(p) => sqlx::query(&query).execute(&p).await.map(|r| r.rows_affected()).map_err(|e| e.to_string()),
            Db::Postgres(p) => sqlx::query(&query).execute(&p).await.map(|r| r.rows_affected()).map_err(|e| e.to_string()),
            Db::MySql(p) => sqlx::query(&query).execute(&p).await.map(|r| r.rows_affected()).map_err(|e| e.to_string()),
        };
        result
    } else {
        Err("Database not connected".to_string())
    }
}

#[tauri::command]
pub async fn search_table(
    state: State<'_, AppState>,
    config: ConnectionConfig,
    table: Table,
    search_text: String,
    page: i64,
    page_size: i64,
) -> Result<Vec<serde_json::Value>, String> {
    let key = format!("{config:?}");
    let maybe_db = {
        let db_lock = state.0.lock().unwrap();
        if let Some(db) = db_lock.get(&key) {
            match db {
                Db::Sqlite(p) => Some(Db::Sqlite(p.clone())),
                Db::Postgres(p) => Some(Db::Postgres(p.clone())),
                Db::MySql(p) => Some(Db::MySql(p.clone())),
            }
        } else { None }
    };

    if let Some(db) = maybe_db {
        let offset = page * page_size;
        let mut query = format!("SELECT * FROM {} LIMIT {} OFFSET {}", table.name, page_size, offset);
        
        if !search_text.trim().is_empty() {
            let safe_text = search_text.replace("'", "''");
            let mut where_clauses = Vec::new();
            let is_postgres = matches!(config, ConnectionConfig::Postgres { .. });
            let is_mysql = matches!(config, ConnectionConfig::Mysql { .. });

            for col in &table.columns {
                let safe_col = col.name.replace("\"", "").replace("'", "").replace("`", "");
                if is_postgres {
                    where_clauses.push(format!("CAST({} AS TEXT) ILIKE '%{}%'", safe_col, safe_text));
                } else if is_mysql {
                    where_clauses.push(format!("CAST({} AS CHAR) LIKE '%{}%'", safe_col, safe_text));
                } else {
                    where_clauses.push(format!("CAST({} AS TEXT) LIKE '%{}%'", safe_col, safe_text));
                }
            }
            
            let where_str = where_clauses.join(" OR ");
            query = format!("SELECT * FROM {} WHERE {} LIMIT {} OFFSET {}", table.name, where_str, page_size, offset);
        }

        let mut results = Vec::new();
        match db {
            Db::Sqlite(p) => {
                let rows = sqlx::query(&query).fetch_all(&p).await.map_err(|e| e.to_string())?;
                for row in rows { results.push(sqlite_row_to_json(&row, &table.columns)); }
            },
            Db::Postgres(p) => {
                let rows = sqlx::query(&query).fetch_all(&p).await.map_err(|e| e.to_string())?;
                for row in rows { results.push(pg_row_to_json(&row, &table.columns)); }
            },
            Db::MySql(p) => {
                let rows = sqlx::query(&query).fetch_all(&p).await.map_err(|e| e.to_string())?;
                for row in rows { results.push(mysql_row_to_json(&row, &table.columns)); }
            },
        }
        Ok(results)
    } else {
        Err("Database not connected".to_string())
    }
}

// --- NEW: FETCH SPECIFIC ROWS FOR UNDO/REDO ---
#[tauri::command]
pub async fn query_rows(
    state: State<'_, AppState>,
    config: ConnectionConfig,
    table: Table,
    query: String,
) -> Result<Vec<serde_json::Value>, String> {
    let key = format!("{config:?}");
    let maybe_db = {
        let db_lock = state.0.lock().unwrap();
        if let Some(db) = db_lock.get(&key) {
            match db {
                Db::Sqlite(p) => Some(Db::Sqlite(p.clone())),
                Db::Postgres(p) => Some(Db::Postgres(p.clone())),
                Db::MySql(p) => Some(Db::MySql(p.clone())),
            }
        } else { None }
    };

    if let Some(db) = maybe_db {
        let mut results = Vec::new();
        match db {
            Db::Sqlite(p) => {
                let rows = sqlx::query(&query).fetch_all(&p).await.map_err(|e| e.to_string())?;
                for row in rows { results.push(sqlite_row_to_json(&row, &table.columns)); }
            },
            Db::Postgres(p) => {
                let rows = sqlx::query(&query).fetch_all(&p).await.map_err(|e| e.to_string())?;
                for row in rows { results.push(pg_row_to_json(&row, &table.columns)); }
            },
            Db::MySql(p) => {
                let rows = sqlx::query(&query).fetch_all(&p).await.map_err(|e| e.to_string())?;
                for row in rows { results.push(mysql_row_to_json(&row, &table.columns)); }
            },
        }
        Ok(results)
    } else {
        Err("Database not connected".to_string())
    }
}

// --- HELPER FUNCTIONS FOR JSON CONVERSION ---
fn pg_row_to_json(row: &sqlx::postgres::PgRow, columns: &[crate::model::Column]) -> serde_json::Value {
    use sqlx::Row;
    let mut map = serde_json::Map::new();
    for col in columns {
        let val = match row.try_get::<String, _>(col.name.as_str()) {
            Ok(s) => serde_json::Value::String(s),
            Err(_) => match row.try_get::<i32, _>(col.name.as_str()) {
                Ok(i) => serde_json::Value::Number(i.into()),
                Err(_) => match row.try_get::<i64, _>(col.name.as_str()) {
                    Ok(i) => serde_json::Value::Number(i.into()),
                    Err(_) => match row.try_get::<f64, _>(col.name.as_str()) {
                        Ok(f) => serde_json::Value::Number(serde_json::Number::from_f64(f).unwrap_or(0.into())),
                        Err(_) => match row.try_get::<bool, _>(col.name.as_str()) {
                            Ok(b) => serde_json::Value::Bool(b),
                            Err(_) => serde_json::Value::Null,
                        }
                    }
                }
            }
        };
        map.insert(col.name.clone(), val);
    }
    serde_json::Value::Object(map)
}

fn mysql_row_to_json(row: &sqlx::mysql::MySqlRow, columns: &[crate::model::Column]) -> serde_json::Value {
    use sqlx::Row;
    let mut map = serde_json::Map::new();
    for col in columns {
        let val = match row.try_get::<String, _>(col.name.as_str()) {
            Ok(s) => serde_json::Value::String(s),
            Err(_) => match row.try_get::<i32, _>(col.name.as_str()) {
                Ok(i) => serde_json::Value::Number(i.into()),
                Err(_) => match row.try_get::<i64, _>(col.name.as_str()) {
                    Ok(i) => serde_json::Value::Number(i.into()),
                    Err(_) => match row.try_get::<f64, _>(col.name.as_str()) {
                        Ok(f) => serde_json::Value::Number(serde_json::Number::from_f64(f).unwrap_or(0.into())),
                        Err(_) => serde_json::Value::Null,
                    }
                }
            }
        };
        map.insert(col.name.clone(), val);
    }
    serde_json::Value::Object(map)
}

fn sqlite_row_to_json(row: &sqlx::sqlite::SqliteRow, columns: &[crate::model::Column]) -> serde_json::Value {
    use sqlx::Row;
    let mut map = serde_json::Map::new();
    for col in columns {
        let val = match row.try_get::<String, _>(col.name.as_str()) {
            Ok(s) => serde_json::Value::String(s),
            Err(_) => match row.try_get::<i32, _>(col.name.as_str()) {
                Ok(i) => serde_json::Value::Number(i.into()),
                Err(_) => match row.try_get::<i64, _>(col.name.as_str()) {
                    Ok(i) => serde_json::Value::Number(i.into()),
                    Err(_) => match row.try_get::<f64, _>(col.name.as_str()) {
                        Ok(f) => serde_json::Value::Number(serde_json::Number::from_f64(f).unwrap_or(0.into())),
                        Err(_) => serde_json::Value::Null,
                    }
                }
            }
        };
        map.insert(col.name.clone(), val);
    }
    serde_json::Value::Object(map)
}
