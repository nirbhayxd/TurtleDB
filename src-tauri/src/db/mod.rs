pub mod mysql;
pub mod postgres;
pub mod sqlite;

use anyhow::Result;
use sqlx::{MySqlPool, PgPool, SqlitePool};
use crate::model::{ConnectionConfig, Table};

pub enum Db {
    Sqlite(SqlitePool),
    Postgres(PgPool),
    MySql(MySqlPool),
}

impl Db {
    pub async fn connect(config: &ConnectionConfig) -> Result<Self> {
        Ok(match config {
            ConnectionConfig::Sqlite { path } => {
                Db::Sqlite(SqlitePool::connect(&format!("sqlite://{path}?mode=rwc")).await?)
            }
            ConnectionConfig::Postgres { url } => Db::Postgres(PgPool::connect(url).await?),
            ConnectionConfig::Mysql { url } => Db::MySql(MySqlPool::connect(url).await?),
        })
    }

    pub async fn introspect(&self) -> Result<Vec<Table>> {
        match self {
            Db::Sqlite(p) => sqlite::introspect(p).await,
            Db::Postgres(p) => postgres::introspect(p).await,
            Db::MySql(p) => mysql::introspect(p).await,
        }
    }
}
