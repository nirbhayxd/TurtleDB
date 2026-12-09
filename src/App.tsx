import { useState, useMemo, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { AgGridReact } from "ag-grid-react";
import type { Table } from "./types";
import TermsContent from "./TermsContent";
import GuideContent from "./GuideContent";

import "ag-grid-community/styles/ag-grid.css";
import "ag-grid-community/styles/ag-theme-alpine.css";
import "./App.css";

type DbType = "postgres" | "mysql" | "sqlite" | "custom";
type Theme = "light" | "dark";
type SqlHistory = { label: string, undoQueries: string[], redoQueries: string[], schemaChange?: boolean, undoFrom?: number, redoFrom?: number };

class StepError extends Error {
  index: number;
  constructor(index: number, message: string) { super(message); this.index = index; }
}

// --- ICONS ---
const MoonIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
  </svg>
);

const SunIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="5"></circle>
    <line x1="12" y1="1" x2="12" y2="3"></line>
    <line x1="12" y1="21" x2="12" y2="23"></line>
    <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line>
    <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line>
    <line x1="1" y1="12" x2="3" y2="12"></line>
    <line x1="21" y1="12" x2="23" y2="12"></line>
    <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line>
    <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>
  </svg>
);

const SearchIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="8"></circle>
    <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
  </svg>
);

const UndoIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 14l-4-4 4-4"/>
    <path d="M5 10h11a4 4 0 1 1 0 8h-1"/>
  </svg>
);

const RedoIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M15 14l4-4-4-4"/>
    <path d="M19 10H8a4 4 0 1 0 0 8h1"/>
  </svg>
);

const ThemeToggle = ({ isDark, onToggle }: { isDark: boolean, onToggle: () => void }) => (
  <div
    onClick={onToggle}
    style={{
      display: "flex", alignItems: "center", background: isDark ? "#0d1117" : "#ffffff",
      border: `1px solid ${isDark ? "#30363d" : "#d0d7de"}`, borderRadius: "20px", padding: "2px",
      cursor: "pointer", width: "64px", height: "32px", position: "relative",
      boxShadow: "inset 0 1px 2px rgba(0,0,0,0.05)", transition: "background 0.3s"
    }}
  >
    <div style={{
      position: "absolute", top: "2px", left: isDark ? "2px" : "32px", width: "28px", height: "26px",
      background: isDark ? "#30363d" : "#3B82F6", borderRadius: "16px", transition: "all 0.2s ease-in-out", zIndex: 1
    }} />
    <div style={{ zIndex: 2, width: "30px", display: "flex", justifyContent: "center", color: isDark ? "#c9d1d9" : "#8b949e" }}>
      <MoonIcon />
    </div>
    <div style={{ zIndex: 2, width: "30px", display: "flex", justifyContent: "center", color: isDark ? "#8b949e" : "#ffffff" }}>
      <SunIcon />
    </div>
  </div>
);

export default function App() {
  const [theme, setTheme] = useState<Theme>("dark");
  const isDark = theme === "dark";

  const c = {
    bg: isDark ? "#0d1117" : "#f6f8fa", 
    surface: isDark ? "#161b22" : "#ffffff",
    surfaceHover: isDark ? "#21262d" : "#eaeef2",
    text: isDark ? "#c9d1d9" : "#24292f",
    textMuted: isDark ? "#8b949e" : "#57606a",
    border: isDark ? "#30363d" : "#d0d7de",
    inputBg: isDark ? "#0d1117" : "#ffffff",
    primary: isDark ? "#238636" : "#2da44e",
    primaryHover: isDark ? "#2ea043" : "#2c974b",
    accent: isDark ? "#58a6ff" : "#0969da",
    success: isDark ? "#238636" : "#2da44e",
    danger: isDark ? "#f85149" : "#cf222e",
    dangerBg: isDark ? "rgba(248, 81, 73, 0.1)" : "#ffebe9",
    debugBg: isDark ? "#0d1117" : "#ffffff",
    headerBg: isDark ? "#161b22" : "#f6f8fa",
    headerText: isDark ? "#c9d1d9" : "#24292f",
    headerBorder: isDark ? "#30363d" : "#d0d7de",
    overlayBg: isDark ? "rgba(1, 4, 9, 0.8)" : "rgba(27, 31, 36, 0.5)"
  };

  const [agreed, setAgreed] = useState(false);
  const [confirmRead, setConfirmRead] = useState(false);
  const [picker, setPicker] = useState<{ rows: any[], action: "delete" | "update", sql: string } | null>(null);
  const [pickerFilter, setPickerFilter] = useState("");
  const [pendingConfirm, setPendingConfirm] = useState<{ title: string, message: string, sql: string } | null>(null);
  const [view, setView] = useState<"select-db" | "login-form">("select-db");
  const [dbType, setDbType] = useState<DbType>("postgres");
  
  const [host, setHost] = useState("");
  const [port, setPort] = useState("");
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [dbName, setDbName] = useState("");
  const [sqlitePath, setSqlitePath] = useState("");
  const [customUrl, setCustomUrl] = useState("");
  
  const [isConnected, setIsConnected] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [configStr, setConfigStr] = useState("");

  const [tables, setTables] = useState<Table[]>([]);
  const [activeTable, setActiveTable] = useState<Table | null>(null);
  const [gridData, setGridData] = useState<any[]>([]);
  const [page, setPage] = useState(0);
  const [pageSize] = useState(50);

  const [searchText, setSearchText] = useState("");
  const [searchResults, setSearchResults] = useState<any[] | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  const [undoStack, setUndoStack] = useState<SqlHistory[]>([]);
  const [redoStack, setRedoStack] = useState<SqlHistory[]>([]);

  const [command, setCommand] = useState("");
  const [commandOutput, setCommandOutput] = useState<{ type: "error" | "success", msg: string } | null>(null);
  const [debugLog, setDebugLog] = useState<{ time: string, type: 'info' | 'error', query: string }[]>([]);
  const [showDebug, setShowDebug] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const debugEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (showDebug) debugEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [debugLog, showDebug]);

  const handleSelectDb = (type: DbType) => {
    setDbType(type);
    setError("");
    
    setHost(""); setPort(""); setUser(""); setPassword(""); setDbName(""); setSqlitePath(""); setCustomUrl("");

    if (type === "postgres") setPort("5432");
    else if (type === "mysql") setPort("3306");

    setView("login-form");
  };

  useEffect(() => {
    if (dbType === "custom" && customUrl) {
      try {
        const url = new URL(customUrl);
        setHost(url.hostname);
        setPort(url.port);
        setUser(url.username);
        setPassword(url.password);
        setDbName(url.pathname.replace("/", ""));
      } catch (e) {}
    }
  }, [customUrl, dbType]);

  async function handleConnect() {
    setLoading(true); setError("");
    try {
      let config: any;
      let finalUrl = "";

      if (dbType === "sqlite") {
        config = { engine: "sqlite", path: sqlitePath };
        finalUrl = sqlitePath;
      } else if (dbType === "custom") {
        if (!customUrl.trim()) throw new Error("Please provide a connection URL.");
        
        const protocolMatch = customUrl.match(/^([a-z]+):\/\//i);
        if (!protocolMatch) throw new Error("Invalid URL format. Must start with postgres:// or mysql://");
        
        let engine = protocolMatch[1].toLowerCase();
        if (engine === "postgresql") engine = "postgres";
        if (engine === "mariadb") engine = "mysql";
        
        if (engine !== "postgres" && engine !== "mysql") {
          throw new Error(`Engine '${engine}' is not supported by this app's backend.`);
        }

        config = { engine: engine, url: customUrl };
        finalUrl = customUrl;
      } else {
        const protocol = dbType === "postgres" ? "postgres" : "mysql";
        finalUrl = `${protocol}://${user}:${password}@${host}:${port}/${dbName}`;
        config = { engine: dbType, url: finalUrl };
      }
      
      setConfigStr(finalUrl);
      const fetchedTables = await invoke<Table[]>("connect", { config });
      
      setTables(fetchedTables);
      if (fetchedTables.length > 0) {
        const currentTableExists = fetchedTables.find(t => t.name === activeTable?.name);
        setActiveTable(currentTableExists || fetchedTables[0]);
      }
      setIsConnected(true);
    } catch (e) { 
      setError(String(e)); 
    } finally { 
      setLoading(false); 
    }
  }

  const fetchTableData = async (table: Table, currentPage: number, size: number, search: string = "") => {
    if (!configStr) return;
    try {
      const results = await invoke<any[]>("search_table", {
        config: { engine: dbType === "custom" ? "postgres" : dbType, url: configStr },
        table: table,
        searchText: search,
        page: currentPage,
        pageSize: size
      });
      const dataWithIds = results.map((r, i) => ({ ...r, id: `real_${i}_${Date.now()}` }));
      setGridData(dataWithIds);
    } catch (e) {}
  };

  useEffect(() => {
    if (activeTable && isConnected) {
      setPage(0);
      fetchTableData(activeTable, 0, pageSize, "");
      setSearchText("");
      setIsSearchOpen(false);
      setUndoStack([]);
      setRedoStack([]);
    }
  }, [activeTable?.name, isConnected]);

  const onPaginationChanged = (event: any) => {
    if (event.newPage && activeTable) {
      const newPage = event.api.paginationGetCurrentPage();
      setPage(newPage);
      fetchTableData(activeTable, newPage, pageSize, "");
    }
  };

  const handleSearch = async () => {
    if (!searchText.trim() || !activeTable || !configStr) return;
    try {
      const results = await invoke<any[]>("search_table", {
        config: { engine: dbType === "custom" ? "postgres" : dbType, url: configStr },
        table: activeTable,
        searchText: searchText,
        page: 0,
        pageSize: 20 
      });
      setSearchResults(results);
    } catch (e) { alert("Search error: " + e); }
  };

  const columnDefs = useMemo(() => {
    if (!activeTable) return [];
    return activeTable.columns.map((col) => ({
      field: col.name,
      headerName: col.name.toUpperCase(),
      sortable: true,
      filter: true,
      resizable: true,
      editable: true,
      minWidth: 150,
    }));
  }, [activeTable]);

  const logAndExecute = async (query: string) => {
    const time = new Date().toLocaleTimeString();
    try {
      const rowsAffected = await invoke<number>("execute_sql", { 
        config: { engine: dbType === "custom" ? "postgres" : dbType, url: configStr }, 
        query 
      });
      setDebugLog(prev => [...prev, { time, type: 'info', query: `${query.length > 400 ? query.slice(0, 400) + " ..." : query} (${rowsAffected} rows affected)` }]);
      return rowsAffected;
    } catch (e) {
      setDebugLog(prev => [...prev, { time, type: 'error', query: `${query.length > 400 ? query.slice(0, 400) + " ..." : query} | ERROR: ${e}` }]);
      throw e;
    }
  };

  const parseInstruction = (text: string, bulk: boolean = false): string => {
    if (!activeTable) throw new Error("Please select a table first.");
    const cleanText = text.toLowerCase().replace(/[,;:'"!?]/g, "").replace(/\.(?=\s|$)/g, "").trim();
    
    const addColMatch = cleanText.match(/^(?:create|add)\s+(?:new\s+)?column\s+([a-zA-Z0-9_]+)(?:\s+(.+))?$/i);
    if (addColMatch) {
      const colName = addColMatch[1];
      const colType = addColMatch[2] ? addColMatch[2].toUpperCase() : "VARCHAR(255)";
      return `ALTER TABLE ${activeTable.name} ADD COLUMN ${colName} ${colType};`;
    }

    const dropColMatch = cleanText.match(/^(?:drop|delete|remove)\s+column\s+([a-zA-Z0-9_]+)$/i);
    if (dropColMatch) {
      return `ALTER TABLE ${activeTable.name} DROP COLUMN ${dropColMatch[1]};`;
    }

    const words = cleanText.split(/\s+/);
    const pkCol = activeTable.columns.find(c => c.is_primary_key)?.name || "id";
    const nameCol = activeTable.columns.find(c => c.name.toLowerCase().includes("name"))?.name || pkCol;
    const nameType = activeTable.columns.find(c => c.name === nameCol)?.data_type.toLowerCase() || "";
    const nameIsText = /char|text|string/.test(nameType);
    const nameCond = (t: string) => {
      const safe = t.replace(/'/g, "''");
      return nameIsText ? `LOWER(${nameCol}) = '${safe}'` : `${nameCol} = '${safe}'`;
    };

    const isInsert = words.some(w => ["add", "insert", "create"].includes(w));
    const isUpdate = words.some(w => ["set", "change", "update", "modify"].includes(w));
    const isDelete = words.some(w => ["delete", "remove", "drop"].includes(w));

    if (!isInsert && !isUpdate && !isDelete) {
      if (cleanText.startsWith("select") || cleanText.startsWith("alter")) return text;
      throw new Error("Could not understand the action.");
    }

    const formatValue = (val: string, colName: string) => {
      const type = activeTable.columns.find(c => c.name === colName)?.data_type.toLowerCase() || "";
      if (type.includes("int") || type.includes("float") || type.includes("numeric") || type.includes("decimal")) {
        const numMatch = val.match(/-?\d+(\.\d+)?/);
        if (!numMatch) throw new Error(`Value '${val}' is not a valid number.`);
        return numMatch[0];
      }
      if (type.includes("bool")) return val.includes("true") || val.includes("1") || val.includes("yes") ? "true" : "false";
      return `'${val.replace(/'/g, "''")}'`;
    };

    const getValueAfter = (index: number) => {
      for (let i = index + 1; i < words.length; i++) {
        if (!["to", "is", "=", "with", "as"].includes(words[i])) return words[i];
      }
      return null;
    };

    if (isDelete) {
      const skipWords = ["delete", "remove", "drop", "user", "employee", "id", "where"];
      if (bulk) skipWords.push("all", "every", "everything", "rows", "records", "entries");
      let target = words.filter(w => !skipWords.includes(w)).join(" ").trim();
      if (!target && bulk) return `DELETE FROM ${activeTable.name} WHERE 1 = 1;`;
      if (!target) throw new Error("Who to delete?");
      const isNum = !isNaN(Number(target));
      return `DELETE FROM ${activeTable.name} WHERE ${isNum ? `${pkCol} = ${target}` : nameCond(target)};`;
    }

    if (isInsert) {
      const cols = [];
      const vals = [];
      for (let i = 0; i < words.length; i++) {
        const matchedCol = activeTable.columns.find(c => c.name.toLowerCase() === words[i] || c.name.toLowerCase().replace(/_/g, "") === words[i]);
        if (matchedCol) {
          let nextIndex = i + 1;
          if (matchedCol.name.includes("_") && i + 1 < words.length) {
            if (words[i] + words[i + 1] === matchedCol.name.toLowerCase().replace(/_/g, "")) nextIndex = i + 2; 
          }
          const val = getValueAfter(nextIndex - 1);
          if (val) {
            cols.push(matchedCol.name);
            vals.push(formatValue(val, matchedCol.name));
            i = nextIndex - 1; 
          }
        }
      }
      if (cols.length === 0) throw new Error("No columns found.");
      return `INSERT INTO ${activeTable.name} (${cols.join(", ")}) VALUES (${vals.join(", ")});`;
    }

    if (isUpdate) {
      let targetCol = null;
      let colIndex = -1;
      for (let i = 0; i < words.length; i++) {
        const matchedCol = activeTable.columns.find(c => c.name.toLowerCase() === words[i]);
        if (matchedCol && matchedCol.name !== pkCol && matchedCol.name !== nameCol) {
          targetCol = matchedCol; colIndex = i; break;
        }
      }
      if (!targetCol) throw new Error("No column to update.");
      
      let newValueRaw = null;
      const toIndex = words.findIndex(w => ["to", "="].includes(w));
      
      if (toIndex !== -1 && toIndex + 1 < words.length) {
          newValueRaw = words[toIndex + 1];
      } else {
          newValueRaw = words[colIndex + 1];
      }
      if (!newValueRaw) throw new Error("No new value found.");

      let targetRow = null;
      const ofIndex = words.findIndex(w => ["of", "for", "where"].includes(w));
      
      if (ofIndex !== -1) {
          if (toIndex !== -1 && ofIndex < toIndex) {
              targetRow = words.slice(ofIndex + 1, toIndex).join(" ").trim(); 
          } else {
              targetRow = words.slice(ofIndex + 1).join(" ").trim();
          }
      } else {
          targetRow = words.filter(w => w !== words[colIndex] && w !== newValueRaw && !["set", "change", "update", "to", "="].includes(w)).join(" ").trim();
      }

      if (targetRow) {
          targetRow = targetRow.replace(/(user|employee|id)\s+/gi, "").trim();
      }
      if (bulk) {
          targetRow = (targetRow || "").replace(/\b(all|every|everything|rows|records|entries)\b/gi, "").trim();
          if (!targetRow) {
              return `UPDATE ${activeTable.name} SET ${targetCol.name} = ${formatValue(newValueRaw, targetCol.name)} WHERE 1 = 1;`;
          }
      }
      
      if (!targetRow) throw new Error("No target row identified.");
      
      const isNumTarget = !isNaN(Number(targetRow));
      return `UPDATE ${activeTable.name} SET ${targetCol.name} = ${formatValue(newValueRaw, targetCol.name)} WHERE ${isNumTarget ? `${pkCol} = ${targetRow}` : nameCond(targetRow)};`;
    }

    throw new Error("Could not parse instruction.");
  };

  // ---------- SQL helpers ----------
  const engine: "postgres" | "mysql" | "sqlite" =
    dbType === "sqlite" ? "sqlite"
    : dbType === "mysql" ? "mysql"
    : dbType === "custom" ? (/^(mysql|mariadb):/i.test(configStr) ? "mysql" : "postgres")
    : "postgres";

  const dbConfig = { engine: dbType === "custom" ? "postgres" : dbType, url: configStr };

  const sqlLit = (v: any): string => {
    if (v === null || v === undefined) return "NULL";
    if (typeof v === "number") return Number.isFinite(v) ? String(v) : "NULL";
    if (typeof v === "boolean") return engine === "sqlite" ? (v ? "1" : "0") : (v ? "true" : "false");
    if (typeof v === "object") v = JSON.stringify(v);
    let str = String(v).replace(/'/g, "''");
    if (engine === "mysql") str = str.replace(/\\/g, "\\\\");
    return `'${str}'`;
  };

  // WHERE condition that describes one exact row (used when the table has no primary key)
  const rowCond = (row: any, overrides: Record<string, string> = {}, cols: any[] = activeTable?.columns || []) =>
    cols
      .filter((c: any) => c.name in overrides || row[c.name] !== undefined)
      .map((c: any) => {
        if (c.name in overrides) return `${c.name} = ${overrides[c.name]}`;
        const v = row[c.name];
        return v === null ? `${c.name} IS NULL` : `${c.name} = ${sqlLit(v)}`;
      })
      .join(" AND ");

  // DELETE / UPDATE that can touch at most ONE row, no matter how many rows match the condition
  const limitedDelete = (t: string, cond: string) =>
    engine === "mysql" ? `DELETE FROM ${t} WHERE ${cond} LIMIT 1;`
    : engine === "sqlite" ? `DELETE FROM ${t} WHERE rowid = (SELECT rowid FROM ${t} WHERE ${cond} LIMIT 1);`
    : `DELETE FROM ${t} WHERE ctid = (SELECT ctid FROM ${t} WHERE ${cond} LIMIT 1);`;

  const limitedUpdate = (t: string, setSql: string, cond: string) =>
    engine === "mysql" ? `UPDATE ${t} SET ${setSql} WHERE ${cond} LIMIT 1;`
    : engine === "sqlite" ? `UPDATE ${t} SET ${setSql} WHERE rowid = (SELECT rowid FROM ${t} WHERE ${cond} LIMIT 1);`
    : `UPDATE ${t} SET ${setSql} WHERE ctid = (SELECT ctid FROM ${t} WHERE ${cond} LIMIT 1);`;

  const MAX_UNDOABLE_ROWS = 5000;
  const BULK_DELETE_MAX = 20000;
  const BULK_UPDATE_MAX = 2000;
  const chunk = <T,>(arr: T[], size: number): T[][] => {
    const out: T[][] = [];
    for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
    return out;
  };

  // Re-reads the table list so the grid shows added / dropped columns
  const refreshSchema = async (tableName: string): Promise<Table | undefined> => {
    const cfg: any = engine === "sqlite" ? { engine: "sqlite", path: configStr } : { engine, url: configStr };
    const fetched = await invoke<Table[]>("connect", { config: cfg });
    setTables(fetched);
    const same = fetched.find(t => t.name === tableName);
    if (same) setActiveTable(same);
    return same;
  };

  const handleRunCommand = async (confirmed: boolean = false, chosenRow?: any) => {
    if (!command.trim() || !configStr || !activeTable) return;
    setCommandOutput(null);

    try {
      const table = activeTable;
      const isBulk = /\b(all|every|everything)\b/i.test(command);
      const sqlQuery = parseInstruction(command, isBulk);
      const pk = table.columns.find(c => c.is_primary_key)?.name || null;

      let executeList: string[] = [sqlQuery];
      let undoQueries: string[] = [];
      let redoQueries: string[] = [sqlQuery];
      let schemaChange = false;
      let expectOneRow = false;
      let bulkCount = 0;

      const delM = sqlQuery.match(/^DELETE FROM (\S+) WHERE ([\s\S]+);$/i);
      const updM = sqlQuery.match(/^UPDATE (\S+) SET (\S+) = ([\s\S]+?) WHERE ([\s\S]+);$/i);
      const dropM = sqlQuery.match(/^ALTER TABLE (\S+) DROP COLUMN (\S+);$/i);
      const addM = sqlQuery.match(/^ALTER TABLE (\S+) ADD COLUMN (\S+)\s+([\s\S]+);$/i);
      const insM = sqlQuery.match(/^INSERT INTO (\S+) \(([^)]*)\) VALUES \(([\s\S]*)\);$/i);

      // ---------------- DELETE / UPDATE ----------------
      if (delM || updM) {
        const cond = delM ? delM[2] : updM![4];
        const cap = isBulk ? (delM ? BULK_DELETE_MAX : BULK_UPDATE_MAX) : 100;
        const rows = await invoke<any[]>("query_rows", {
          config: dbConfig,
          table,
          query: `SELECT * FROM ${table.name} WHERE ${cond} LIMIT ${cap + 1};`
        });

        if (rows.length === 0) {
          throw new Error("No matching record found. Nothing was changed.");
        }

        // ----- normal mode: several rows share the name -> let the user pick ONE -----
        if (!isBulk && rows.length > cap) {
          throw new Error(
            `Safety Block: more than ${cap} records match this command. Nothing was changed. ` +
            `Be more specific${pk ? ` and use the ${pk}, e.g. "delete 13"` : ""}.`
          );
        }
        if (!isBulk && rows.length > 1 && !chosenRow) {
          setPickerFilter("");
          setPicker({ rows, action: delM ? "delete" : "update", sql: sqlQuery });
          return;
        }

        // ----- bulk mode: many rows, but only up to a size Undo can fully restore -----
        if (isBulk && rows.length > cap) {
          throw new Error(
            `Safety Block: this would change more than ${cap} rows, which Undo cannot fully restore. Nothing was changed. ` +
            `Take a database backup and run it with your own SQL tool instead.`
          );
        }

        if (isBulk && !confirmed) {
          const whole = /^1\s*=\s*1$/.test(cond.trim());
          setPendingConfirm({
            title: whole ? `This affects the ENTIRE table "${table.name}"` : `This affects ${rows.length} rows`,
            message: delM
              ? `${whole ? "Every row" : `${rows.length} rows`} in "${table.name}" will be deleted (${rows.length} row${rows.length === 1 ? "" : "s"} found). You can use Undo afterwards, but keep a backup.`
              : `${whole ? "Every row" : `${rows.length} rows`} in "${table.name}" will be updated (${rows.length} row${rows.length === 1 ? "" : "s"} found). You can use Undo afterwards, but keep a backup.`,
            sql: sqlQuery
          });
          return;
        }

        if (isBulk) {
          bulkCount = rows.length;
          if (delM) {
            const cols = Object.keys(rows[0]);
            undoQueries = chunk(rows, 200).map(part =>
              `INSERT INTO ${table.name} (${cols.join(", ")}) VALUES ${part.map(r => `(${cols.map(c => sqlLit(r[c])).join(", ")})`).join(", ")};`
            );
            // executeList / redoQueries stay as the original single DELETE (atomic)
          } else {
            if (!pk || rows.some(r => r[pk] == null)) {
              throw new Error("Safety Block: changing many rows at once needs a primary key so Undo can restore each row. Nothing was changed.");
            }
            const col = updM![2];
            undoQueries = rows.map(r => `UPDATE ${table.name} SET ${col} = ${sqlLit(r[col])} WHERE ${pk} = ${sqlLit(r[pk])};`);
            // executeList / redoQueries stay as the original single UPDATE (atomic)
          }
        } else {
          const row = chosenRow ?? rows[0];
          const execCond = chosenRow ? rowCond(row) : cond;
          expectOneRow = true;
          const hasPk = !!pk && row[pk] != null;

          if (delM) {
            const cols = Object.keys(row);
            undoQueries = [`INSERT INTO ${table.name} (${cols.join(", ")}) VALUES (${cols.map(c => sqlLit(row[c])).join(", ")});`];
            if (hasPk) {
              const d = `DELETE FROM ${table.name} WHERE ${pk} = ${sqlLit(row[pk!])};`;
              executeList = [d];
              redoQueries = [d];
            } else {
              executeList = [limitedDelete(table.name, execCond)];
              redoQueries = [limitedDelete(table.name, rowCond(row))];
            }
          } else {
            const col = updM![2];
            const newLit = updM![3];
            const oldLit = sqlLit(row[col]);
            if (hasPk) {
              const where = `${pk} = ${sqlLit(row[pk!])}`;
              executeList = [`UPDATE ${table.name} SET ${col} = ${newLit} WHERE ${where};`];
              redoQueries = executeList;
              undoQueries = [`UPDATE ${table.name} SET ${col} = ${oldLit} WHERE ${where};`];
            } else {
              executeList = [limitedUpdate(table.name, `${col} = ${newLit}`, execCond)];
              redoQueries = [limitedUpdate(table.name, `${col} = ${newLit}`, rowCond(row))];
              undoQueries = [limitedUpdate(table.name, `${col} = ${oldLit}`, rowCond(row, { [col]: newLit }))];
            }
          }
        }
      }

      // ---------------- DROP COLUMN (fully undoable) ----------------
      else if (dropM) {
        const colDef = table.columns.find(c => c.name.toLowerCase() === dropM[2].toLowerCase());
        if (!colDef) throw new Error(`Column '${dropM[2]}' does not exist in ${table.name}.`);
        if (colDef.is_primary_key) throw new Error(`Safety Block: '${colDef.name}' is the primary key. Dropping it is not allowed from here.`);
        if (table.columns.length <= 1) throw new Error("Safety Block: you cannot drop the only column of a table.");

        if (!confirmed) {
          setPendingConfirm({
            title: `This drops the ENTIRE column "${colDef.name}"`,
            message: `All values in the "${colDef.name}" column of "${table.name}" will be removed. Undo can restore it (up to ${MAX_UNDOABLE_ROWS} rows), but keep a backup.`,
            sql: sqlQuery
          });
          return;
        }

        const rows = await invoke<any[]>("query_rows", {
          config: dbConfig,
          table,
          query: `SELECT * FROM ${table.name} LIMIT ${MAX_UNDOABLE_ROWS + 1};`
        });
        if (rows.length > MAX_UNDOABLE_ROWS) {
          throw new Error(`Safety Block: this table has more than ${MAX_UNDOABLE_ROWS} rows, so the column could not be restored by Undo. Back up the database and drop the column with your own SQL tool.`);
        }

        let type = colDef.data_type;
        if (engine === "mysql" && /^varchar$/i.test(type)) type = "VARCHAR(255)";
        undoQueries.push(`ALTER TABLE ${table.name} ADD COLUMN ${colDef.name} ${type};`);

        const others = table.columns.filter(c => c.name !== colDef.name);
        for (const r of rows) {
          const v = r[colDef.name];
          if (v === null || v === undefined) continue;
          if (pk && r[pk] != null) {
            undoQueries.push(`UPDATE ${table.name} SET ${colDef.name} = ${sqlLit(v)} WHERE ${pk} = ${sqlLit(r[pk])};`);
          } else {
            // no primary key: match the row by its other columns; "IS NULL" makes sure each row is filled only once
            const where = `${rowCond(r, {}, others)} AND ${colDef.name} IS NULL`;
            undoQueries.push(limitedUpdate(table.name, `${colDef.name} = ${sqlLit(v)}`, where));
          }
        }
        schemaChange = true;
      }

      // ---------------- ADD COLUMN ----------------
      else if (addM) {
        if (table.columns.some(c => c.name.toLowerCase() === addM[2].toLowerCase())) {
          throw new Error(`Column '${addM[2]}' already exists in ${table.name}.`);
        }
        undoQueries = [`ALTER TABLE ${table.name} DROP COLUMN ${addM[2]};`];
        schemaChange = true;
      }

      // ---------------- INSERT ----------------
      else if (insM) {
        const cols = insM[2].split(",").map(x => x.trim());
        const vals = insM[3].split(",").map(x => x.trim());
        if (cols.length === vals.length) {
          const pkIdx = pk ? cols.indexOf(pk) : -1;
          if (pkIdx !== -1) {
            undoQueries = [`DELETE FROM ${table.name} WHERE ${pk} = ${vals[pkIdx]};`];
          } else {
            undoQueries = [limitedDelete(table.name, cols.map((c, i) => `${c} = ${vals[i]}`).join(" AND "))];
          }
        }
      }

      // ---------------- EXECUTE ----------------
      let totalAffected = 0;
      for (const q of executeList) totalAffected += await logAndExecute(q);

      if (expectOneRow && totalAffected === 0) {
        throw new Error("Command executed, but 0 rows were changed (the value may already be set).");
      }

      let warning = "";
      if (bulkCount > 0 && totalAffected > bulkCount) {
        warning = ` WARNING: ${totalAffected} rows were changed but only ${bulkCount} were saved for Undo (data changed while the command ran).`;
      }

      if (undoQueries.length > 0) {
        setUndoStack(prev => [...prev, { label: sqlQuery, undoQueries, redoQueries, schemaChange }]);
        setRedoStack([]);
      }

      let target: Table = table;
      if (schemaChange) target = (await refreshSchema(table.name)) ?? table;

      setCommandOutput({
        type: warning ? "error" : "success",
        msg: `Executed on DB: ${sqlQuery}${bulkCount > 0 ? ` (${totalAffected} rows)` : ""}${warning}`
      });
      setCommand("");
      fetchTableData(target, page, pageSize, "");

    } catch (e) {
      setCommandOutput({ type: "error", msg: String(e).replace(/^Error:\s*/, "") });
    }
  };

  // Runs statements in order, starting at `from`. If one fails, throws a StepError so the user can retry from that step.
  const applyHistory = async (queries: string[], from: number, schemaChange?: boolean) => {
    if (!activeTable) return 0;
    let missed = 0;
    for (let i = from; i < queries.length; i++) {
      try {
        const n = await logAndExecute(queries[i]);
        if (schemaChange && i > 0 && n === 0) missed++;
      } catch (e) {
        throw new StepError(i, String(e).replace(/^Error:\s*/, ""));
      }
    }
    let target: Table = activeTable;
    if (schemaChange) target = (await refreshSchema(activeTable.name)) ?? activeTable;
    fetchTableData(target, page, pageSize, "");
    return missed;
  };

  const handleUndo = async () => {
    if (undoStack.length === 0 || !activeTable) return;
    const item = undoStack[undoStack.length - 1];

    try {
      const missed = await applyHistory(item.undoQueries, item.undoFrom ?? 0, item.schemaChange);
      setUndoStack(prev => prev.slice(0, -1));
      setRedoStack(prev => [...prev, { ...item, undoFrom: 0 }]);
      setCommandOutput({
        type: missed > 0 ? "error" : "success",
        msg: missed > 0
          ? `Undo finished, but ${missed} value(s) could not be restored. Check the data.`
          : `Reverted: ${item.label}`
      });
    } catch (e) {
      if (e instanceof StepError && e.index > (item.undoFrom ?? 0)) {
        setUndoStack(prev => prev.map((it, idx) => idx === prev.length - 1 ? { ...it, undoFrom: e.index } : it));
        fetchTableData(activeTable, page, pageSize, "");
        setCommandOutput({ type: "error", msg: `Undo stopped at step ${e.index + 1} of ${item.undoQueries.length}: ${e.message}. Click Undo again to continue from there.` });
      } else {
        alert("Undo failed: " + (e instanceof StepError ? e.message : e));
      }
    }
  };

  const handleRedo = async () => {
    if (redoStack.length === 0 || !activeTable) return;
    const item = redoStack[redoStack.length - 1];

    try {
      await applyHistory(item.redoQueries, item.redoFrom ?? 0, item.schemaChange);
      setRedoStack(prev => prev.slice(0, -1));
      setUndoStack(prev => [...prev, { ...item, redoFrom: 0 }]);
      setCommandOutput({ type: "success", msg: `Re-applied: ${item.label}` });
    } catch (e) {
      if (e instanceof StepError && e.index > (item.redoFrom ?? 0)) {
        setRedoStack(prev => prev.map((it, idx) => idx === prev.length - 1 ? { ...it, redoFrom: e.index } : it));
        setCommandOutput({ type: "error", msg: `Redo stopped at step ${e.index + 1} of ${item.redoQueries.length}: ${e.message}. Click Redo again to continue.` });
      } else {
        alert("Redo failed: " + (e instanceof StepError ? e.message : e));
      }
    }
  };

  const sortedModalColumns = useMemo(() => {
    if (!activeTable) return [];
    return [...activeTable.columns].sort((a, b) => {
      if (a.is_primary_key) return -1;
      if (b.is_primary_key) return 1;
      return 0;
    });
  }, [activeTable]);

  // --- RENDER: TERMS & POLICY MODAL ---
  if (!agreed) {
    return (
      <div className="app-shell" data-theme={theme} style={{ background: c.bg, color: c.text, display: "flex", flexDirection: "column", height: "100vh" }}>
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ position: "absolute", top: "20px", right: "20px" }}>
            <ThemeToggle isDark={isDark} onToggle={() => setTheme(isDark ? "light" : "dark")} />
          </div>
          
          <div style={{ background: c.surface, padding: "40px", borderRadius: "16px", width: "100%", maxWidth: "700px", border: `1px solid ${c.border}`, boxShadow: "0 20px 40px -10px rgba(0,0,0,0.3)" }}>
            <h1 style={{ marginTop: 0, fontSize: "24px", fontWeight: 700, textAlign: "center" }}>Terms & Privacy Policy</h1>
            <p style={{ textAlign: "center", color: c.textMuted, marginBottom: "24px", fontSize: "14px" }}>Please read carefully before using TurtleDB.</p>
            
            <div style={{ height: "380px", overflowY: "auto", background: c.bg, border: `1px solid ${c.border}`, borderRadius: "8px", padding: "20px", fontSize: "13px", color: c.textMuted, marginBottom: "24px", lineHeight: 1.7 }}>
              <TermsContent c={c} />
            </div>

            <label style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "13px", color: c.text, marginBottom: "16px", cursor: "pointer" }}>
              <input type="checkbox" checked={confirmRead} onChange={(e) => setConfirmRead(e.target.checked)} />
              I have read and understood these Terms and I accept full responsibility for any commands I run.
            </label>

            <div style={{ display: "flex", gap: "12px", justifyContent: "flex-end" }}>
              <button onClick={() => getCurrentWindow().close()} style={{ padding: "10px 20px", background: "transparent", color: c.danger, border: `1px solid ${c.danger}`, borderRadius: "8px", cursor: "pointer", fontWeight: 600 }}>
                Reject & Close
              </button>
              <button onClick={() => confirmRead && setAgreed(true)} disabled={!confirmRead} style={{ padding: "10px 20px", background: c.primary, color: "white", border: "none", borderRadius: "8px", cursor: confirmRead ? "pointer" : "not-allowed", opacity: confirmRead ? 1 : 0.5, fontWeight: 600 }}>
                I Agree
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- RENDER: DB SELECTION GRID ---
  if (!isConnected && view === "select-db") {
    return (
      <div className="app-shell" data-theme={theme} style={{ background: c.bg, color: c.text, display: "flex", flexDirection: "column", height: "100vh" }}>
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ position: "absolute", top: "20px", right: "20px" }}>
            <ThemeToggle isDark={isDark} onToggle={() => setTheme(isDark ? "light" : "dark")} />
          </div>

          <div style={{ width: "100%", maxWidth: "900px", padding: "20px" }}>
            <h1 style={{ textAlign: "center", marginBottom: "10px", fontSize: "32px", fontWeight: 800, letterSpacing: "-1px" }}>Select Database Engine</h1>
            <p style={{ textAlign: "center", color: c.textMuted, marginBottom: "50px", fontSize: "15px" }}>Choose the type of database you want to connect to.</p>
            
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "20px" }}>
              <div onClick={() => handleSelectDb("postgres")} onMouseEnter={(e) => { e.currentTarget.style.transform = "translateY(-4px)"; e.currentTarget.style.borderColor = c.accent; }} onMouseLeave={(e) => { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.borderColor = c.border; }} style={{ background: c.surface, border: `1px solid ${c.border}`, borderRadius: "16px", padding: "30px 20px", cursor: "pointer", textAlign: "center", transition: "all 0.2s ease", boxShadow: "0 4px 6px rgba(0,0,0,0.05)" }}>
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#336791" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: "16px" }}><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm-1-13h2v6h-2zm0 8h2v2h-2z"/></svg>
                <h3 style={{ margin: 0, fontSize: "18px", fontWeight: 600 }}>PostgreSQL</h3>
              </div>
              <div onClick={() => handleSelectDb("mysql")} onMouseEnter={(e) => { e.currentTarget.style.transform = "translateY(-4px)"; e.currentTarget.style.borderColor = c.accent; }} onMouseLeave={(e) => { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.borderColor = c.border; }} style={{ background: c.surface, border: `1px solid ${c.border}`, borderRadius: "16px", padding: "30px 20px", cursor: "pointer", textAlign: "center", transition: "all 0.2s ease", boxShadow: "0 4px 6px rgba(0,0,0,0.05)" }}>
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#00758F" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: "16px" }}><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm-1-13h2v6h-2zm0 8h2v2h-2z"/></svg>
                <h3 style={{ margin: 0, fontSize: "18px", fontWeight: 600 }}>MySQL / MariaDB</h3>
              </div>
              <div onClick={() => handleSelectDb("sqlite")} onMouseEnter={(e) => { e.currentTarget.style.transform = "translateY(-4px)"; e.currentTarget.style.borderColor = c.accent; }} onMouseLeave={(e) => { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.borderColor = c.border; }} style={{ background: c.surface, border: `1px solid ${c.border}`, borderRadius: "16px", padding: "30px 20px", cursor: "pointer", textAlign: "center", transition: "all 0.2s ease", boxShadow: "0 4px 6px rgba(0,0,0,0.05)" }}>
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#003B57" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: "16px" }}><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm-1-13h2v6h-2zm0 8h2v2h-2z"/></svg>
                <h3 style={{ margin: 0, fontSize: "18px", fontWeight: 600 }}>SQLite</h3>
              </div>
              <div onClick={() => handleSelectDb("custom")} onMouseEnter={(e) => { e.currentTarget.style.transform = "translateY(-4px)"; e.currentTarget.style.borderColor = c.accent; }} onMouseLeave={(e) => { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.borderColor = c.border; }} style={{ background: c.surface, border: `1px solid ${c.border}`, borderRadius: "16px", padding: "30px 20px", cursor: "pointer", textAlign: "center", transition: "all 0.2s ease", boxShadow: "0 4px 6px rgba(0,0,0,0.05)" }}>
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke={c.accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: "16px" }}><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>
                <h3 style={{ margin: 0, fontSize: "18px", fontWeight: 600 }}>Custom URL</h3>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- RENDER: LOGIN FORM ---
  if (!isConnected && view === "login-form") {
    return (
      <div className="app-shell" data-theme={theme} style={{ background: c.bg, color: c.text, display: "flex", flexDirection: "column", height: "100vh" }}>
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ position: "absolute", top: "20px", right: "20px" }}>
            <ThemeToggle isDark={isDark} onToggle={() => setTheme(isDark ? "light" : "dark")} />
          </div>
          
          <div style={{ background: c.surface, padding: "40px", borderRadius: "16px", width: "100%", maxWidth: "440px", border: `1px solid ${c.border}`, boxShadow: "0 20px 40px -10px rgba(0,0,0,0.3)" }}>
            <button onClick={() => setView("select-db")} style={{ background: "transparent", border: "none", color: c.textMuted, cursor: "pointer", marginBottom: "20px", display: "flex", alignItems: "center", gap: "6px", fontSize: "13px", fontWeight: 500 }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg>
              Back to DB Selection
            </button>

            <h1 style={{ textAlign: "center", marginBottom: "30px", fontSize: "24px", fontWeight: 700 }}>
              Connect to {dbType === "postgres" ? "PostgreSQL" : dbType === "mysql" ? "MySQL" : dbType === "sqlite" ? "SQLite" : "Custom DB"}
            </h1>
            
            {dbType === "sqlite" ? (
              <div style={{ marginBottom: "24px" }}>
                <label style={{ fontSize: "12px", color: c.textMuted, fontWeight: 500, marginBottom: "6px", display: "block" }}>Database File Path</label>
                <input type="text" value={sqlitePath} onChange={(e) => setSqlitePath(e.target.value)} placeholder="/path/to/database.db" style={{ width: "100%", padding: "12px", background: c.inputBg, color: c.text, border: `1px solid ${c.border}`, borderRadius: "8px", outline: "none", fontSize: "14px" }} />
              </div>
            ) : dbType === "custom" ? (
              <>
                <div style={{ marginBottom: "20px", padding: "12px", background: c.inputBg, border: `1px solid ${c.border}`, borderRadius: "8px" }}>
                  <label style={{ fontSize: "12px", color: c.textMuted, fontWeight: 500, marginBottom: "6px", display: "block" }}>Connection URL</label>
                  <input type="text" value={customUrl} onChange={(e) => setCustomUrl(e.target.value)} placeholder="postgres://user:pass@host:5432/dbname" style={{ width: "100%", padding: "8px", background: "transparent", color: c.text, border: "none", outline: "none", fontSize: "14px", fontFamily: "monospace" }} />
                </div>
                <div style={{ display: "flex", gap: "12px", marginBottom: "16px" }}>
                  <div style={{ flex: 2 }}>
                    <label style={{ fontSize: "12px", color: c.textMuted, fontWeight: 500, marginBottom: "6px", display: "block" }}>Host</label>
                    <input type="text" value={host} onChange={(e) => setHost(e.target.value)} placeholder="localhost" style={{ width: "100%", padding: "12px", background: c.inputBg, color: c.text, border: `1px solid ${c.border}`, borderRadius: "8px", outline: "none", fontSize: "14px" }} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ fontSize: "12px", color: c.textMuted, fontWeight: 500, marginBottom: "6px", display: "block" }}>Port</label>
                    <input type="text" value={port} onChange={(e) => setPort(e.target.value)} placeholder="5432" style={{ width: "100%", padding: "12px", background: c.inputBg, color: c.text, border: `1px solid ${c.border}`, borderRadius: "8px", outline: "none", fontSize: "14px" }} />
                  </div>
                </div>
                <div style={{ marginBottom: "16px" }}>
                  <label style={{ fontSize: "12px", color: c.textMuted, fontWeight: 500, marginBottom: "6px", display: "block" }}>User</label>
                  <input type="text" value={user} onChange={(e) => setUser(e.target.value)} placeholder="postgres" style={{ width: "100%", padding: "12px", background: c.inputBg, color: c.text, border: `1px solid ${c.border}`, borderRadius: "8px", outline: "none", fontSize: "14px" }} />
                </div>
                <div style={{ marginBottom: "16px" }}>
                  <label style={{ fontSize: "12px", color: c.textMuted, fontWeight: 500, marginBottom: "6px", display: "block" }}>Password</label>
                  <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" style={{ width: "100%", padding: "12px", background: c.inputBg, color: c.text, border: `1px solid ${c.border}`, borderRadius: "8px", outline: "none", fontSize: "14px" }} />
                </div>
                <div style={{ marginBottom: "24px" }}>
                  <label style={{ fontSize: "12px", color: c.textMuted, fontWeight: 500, marginBottom: "6px", display: "block" }}>Database Name</label>
                  <input type="text" value={dbName} onChange={(e) => setDbName(e.target.value)} placeholder="postgres" style={{ width: "100%", padding: "12px", background: c.inputBg, color: c.text, border: `1px solid ${c.border}`, borderRadius: "8px", outline: "none", fontSize: "14px" }} />
                </div>
              </>
            ) : (
              <>
                <div style={{ display: "flex", gap: "12px", marginBottom: "16px" }}>
                  <div style={{ flex: 2 }}>
                    <label style={{ fontSize: "12px", color: c.textMuted, fontWeight: 500, marginBottom: "6px", display: "block" }}>Host</label>
                    <input type="text" value={host} onChange={(e) => setHost(e.target.value)} placeholder="localhost" style={{ width: "100%", padding: "12px", background: c.inputBg, color: c.text, border: `1px solid ${c.border}`, borderRadius: "8px", outline: "none", fontSize: "14px" }} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ fontSize: "12px", color: c.textMuted, fontWeight: 500, marginBottom: "6px", display: "block" }}>Port</label>
                    <input type="text" value={port} onChange={(e) => setPort(e.target.value)} placeholder="5432" style={{ width: "100%", padding: "12px", background: c.inputBg, color: c.text, border: `1px solid ${c.border}`, borderRadius: "8px", outline: "none", fontSize: "14px" }} />
                  </div>
                </div>

                <div style={{ marginBottom: "16px" }}>
                  <label style={{ fontSize: "12px", color: c.textMuted, fontWeight: 500, marginBottom: "6px", display: "block" }}>User</label>
                  <input type="text" value={user} onChange={(e) => setUser(e.target.value)} placeholder="postgres" style={{ width: "100%", padding: "12px", background: c.inputBg, color: c.text, border: `1px solid ${c.border}`, borderRadius: "8px", outline: "none", fontSize: "14px" }} />
                </div>

                <div style={{ marginBottom: "16px" }}>
                  <label style={{ fontSize: "12px", color: c.textMuted, fontWeight: 500, marginBottom: "6px", display: "block" }}>Password</label>
                  <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" style={{ width: "100%", padding: "12px", background: c.inputBg, color: c.text, border: `1px solid ${c.border}`, borderRadius: "8px", outline: "none", fontSize: "14px" }} />
                </div>

                <div style={{ marginBottom: "24px" }}>
                  <label style={{ fontSize: "12px", color: c.textMuted, fontWeight: 500, marginBottom: "6px", display: "block" }}>Database Name</label>
                  <input type="text" value={dbName} onChange={(e) => setDbName(e.target.value)} placeholder="postgres" style={{ width: "100%", padding: "12px", background: c.inputBg, color: c.text, border: `1px solid ${c.border}`, borderRadius: "8px", outline: "none", fontSize: "14px" }} />
                </div>
              </>
            )}

            {error && <div style={{ color: c.danger, background: c.dangerBg, padding: "12px", borderRadius: "8px", marginBottom: "20px", fontSize: "13px", border: `1px solid ${c.danger}40` }}>{error}</div>}

            <button onClick={handleConnect} disabled={loading} style={{ width: "100%", padding: "14px", background: c.primary, color: "white", border: "none", borderRadius: "8px", cursor: loading ? "not-allowed" : "pointer", fontWeight: 600, fontSize: "15px", boxShadow: "0 4px 12px rgba(46, 164, 78, 0.3)", transition: "background 0.2s" }}>
              {loading ? "Connecting..." : "Connect Database"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- RENDER: WORKSPACE ---
  return (
    <div className="app-shell" data-theme={theme} style={{ background: c.bg, color: c.text, display: "flex", flexDirection: "column", height: "100vh" }}>
      
      <div style={{ display: "flex", alignItems: "center", height: "48px", padding: "0 16px", borderBottom: `1px solid ${c.border}`, background: c.surface }}>
        <button onClick={() => setShowGuide(true)} style={{ background: "transparent", border: "none", color: c.textMuted, cursor: "pointer", fontSize: "13px", fontWeight: 500, marginRight: "24px", display: "flex", alignItems: "center", gap: "6px" }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
          Guide
        </button>
        
        <div style={{ width: "1px", height: "20px", background: c.border, margin: "0 16px" }}></div>

        <div style={{ display: "flex", gap: "4px" }}>
          <button onClick={handleUndo} disabled={undoStack.length === 0} style={{ padding: "6px", background: "transparent", border: "none", color: undoStack.length === 0 ? c.textMuted : c.text, borderRadius: "6px", cursor: undoStack.length === 0 ? "not-allowed" : "pointer", opacity: undoStack.length === 0 ? 0.4 : 1 }}>
            <UndoIcon />
          </button>
          <button onClick={handleRedo} disabled={redoStack.length === 0} style={{ padding: "6px", background: "transparent", border: "none", color: redoStack.length === 0 ? c.textMuted : c.text, borderRadius: "6px", cursor: redoStack.length === 0 ? "not-allowed" : "pointer", opacity: redoStack.length === 0 ? 0.4 : 1 }}>
            <RedoIcon />
          </button>
        </div>

        <div style={{ flex: 1 }}></div>

        <button onClick={() => setShowDebug(!showDebug)} style={{ padding: "6px 12px", background: showDebug ? c.accent : "transparent", color: showDebug ? "white" : c.textMuted, border: `1px solid ${showDebug ? c.accent : "transparent"}`, borderRadius: "6px", cursor: "pointer", fontSize: "12px", fontWeight: 500, marginRight: "16px" }}>
          Debug
        </button>
        
        <button onClick={() => setIsConnected(false)} style={{ background: "transparent", border: `1px solid ${c.border}`, color: c.text, padding: "6px 12px", borderRadius: "6px", cursor: "pointer", fontSize: "12px", fontWeight: 500, marginRight: "16px" }}>
          Disconnect
        </button>

        <ThemeToggle isDark={isDark} onToggle={() => setTheme(isDark ? "light" : "dark")} />
      </div>

      <main style={{ flex: 1, minHeight: 0, position: "relative", background: c.bg, padding: "20px" }}>
        <div className="grid-custom ag-theme-alpine" style={{ height: "100%", width: "100%" }}>
          {activeTable ? (
            <AgGridReact
              theme="legacy"
              key={activeTable.name}
              rowData={gridData}
              columnDefs={columnDefs}
              getRowId={(params) => params.data.id}
              rowHeight={36}
              headerHeight={40}
              rowSelection="multiple"
              singleClickEdit={true}
              stopEditingWhenCellsLoseFocus={true}
              defaultColDef={{ editable: true, resizable: true, flex: 1, minWidth: 120 }}
              pagination={true}
              paginationPageSize={pageSize}
              onPaginationChanged={onPaginationChanged}
              overlayNoRowsTemplate="No records found in the database."
            />
          ) : (
             <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: c.textMuted, fontSize: "14px" }}>No tables found in this database.</div>
          )}
        </div>
      </main>

      {showDebug && (
        <div style={{ height: "200px", background: c.debugBg, color: c.text, borderTop: `1px solid ${c.border}`, display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 16px", borderBottom: `1px solid ${c.border}`, background: c.surface }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <b style={{ fontSize: "12px", color: c.textMuted, fontWeight: 600 }}>Debug Console</b>
            </div>
            <div style={{ display: "flex", gap: "12px" }}>
              <button onClick={() => setShowDebug(false)} style={{ background: "transparent", color: c.textMuted, border: "none", cursor: "pointer", fontSize: "11px", fontWeight: 600 }}>Close</button>
            </div>
          </div>
          <div style={{ flex: 1, overflowY: "auto", padding: "12px 16px", fontFamily: "'JetBrains Mono', monospace", fontSize: "12px", lineHeight: 1.6 }}>
            {debugLog.length === 0 ? <div style={{ color: c.textMuted }}>Ready. Waiting for SQL commands...</div> : debugLog.map((log, i) => (
              <div key={i} style={{ color: log.type === 'error' ? c.danger : c.success, marginBottom: "8px", wordBreak: "break-all", borderLeft: `2px solid ${log.type === 'error' ? c.danger : c.success}`, paddingLeft: "10px" }}>
                <span style={{ opacity: 0.5, marginRight: "12px", color: c.textMuted }}>{log.time}</span> 
                {log.type === 'error' ? '[ERROR] ' : '[OK] '} {log.query}
              </div>
            ))}
            <div ref={debugEndRef} />
          </div>
        </div>
      )}

      <div style={{ padding: "12px 16px", background: c.surface, borderTop: `1px solid ${c.border}`, display: "flex", flexDirection: "column", gap: "8px" }}>
        <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
          
          <div style={{ display: "flex", alignItems: "center", flex: 1, background: c.inputBg, border: `1px solid ${c.border}`, borderRadius: "8px", padding: "0 12px", height: "40px", boxShadow: "inset 0 1px 2px rgba(0,0,0,0.05)" }}>
            <span style={{ fontSize: "14px", color: c.primary, fontFamily: "'JetBrains Mono', monospace", fontWeight: "bold", marginRight: "12px" }}>&gt;</span>
            <input
              type="text"
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleRunCommand()}
              placeholder="e.g. delete 13 or set salary of 13 to 5000"
              style={{ flex: 1, padding: "8px 0", background: "transparent", color: c.text, border: "none", fontFamily: "'JetBrains Mono', monospace", fontSize: "13px", outline: "none" }}
            />
          </div>
          
          <button onClick={() => handleRunCommand()} style={{ padding: "0 20px", height: "40px", background: c.primary, color: "white", border: "none", borderRadius: "8px", cursor: "pointer", fontWeight: 600, fontSize: "13px" }}>
            Run Command
          </button>

          <div style={{ width: "1px", height: "24px", background: c.border, margin: "0 4px" }}></div>

          <div style={{ display: "flex", alignItems: "center" }}>
            <div style={{
              display: "flex",
              alignItems: "center",
              width: isSearchOpen ? "250px" : "0px",
              opacity: isSearchOpen ? 1 : 0,
              overflow: "hidden",
              transition: "width 0.3s ease, opacity 0.3s ease",
              background: c.inputBg,
              border: `1px solid ${c.border}`,
              borderRight: "none",
              borderRadius: "8px 0 0 8px",
              height: "40px",
              padding: isSearchOpen ? "0 12px" : "0",
            }}>
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSearch()} 
                placeholder="Search by ID or name..."
                style={{ width: "100%", border: "none", background: "transparent", color: c.text, outline: "none", fontSize: "13px" }}
              />
            </div>
            <button
              onClick={() => setIsSearchOpen(!isSearchOpen)}
              style={{
                display: "flex", alignItems: "center", justifyContent: "center", width: "40px", height: "40px",
                background: isSearchOpen ? c.inputBg : "transparent", border: `1px solid ${isSearchOpen ? c.border : "transparent"}`,
                borderRadius: isSearchOpen ? "0 8px 8px 0" : "8px", color: isSearchOpen ? c.text : c.textMuted,
                cursor: "pointer", transition: "all 0.3s ease"
              }}
            >
              <SearchIcon />
            </button>
          </div>

        </div>
        
        {commandOutput && (
          <div style={{ 
            color: commandOutput.type === "error" ? c.danger : c.success, fontSize: "12px", fontFamily: "'JetBrains Mono', monospace", padding: "8px 12px", 
            background: commandOutput.type === "error" ? c.dangerBg : (isDark ? "rgba(35, 134, 54, 0.1)" : "#dafbe1"),
            borderRadius: "6px", border: `1px solid ${commandOutput.type === "error" ? c.danger : c.success}30`, whiteSpace: "pre-wrap" 
          }}>
            {commandOutput.msg}
          </div>
        )}
      </div>

      <footer style={{ display: "flex", alignItems: "flex-end", height: "36px", background: c.bg, borderTop: `1px solid ${c.border}`, padding: "0 16px", overflowX: "auto" }}>
        <div style={{ display: "flex", alignItems: "center", padding: "0 12px", height: "28px", background: c.surface, border: `1px solid ${c.border}`, borderBottom: "none", borderTopLeftRadius: "6px", borderTopRightRadius: "6px", fontSize: "12px", marginRight: "4px", color: c.textMuted, fontWeight: 500 }}>
          <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: c.success, marginRight: "8px" }}></span>
          {dbType === "custom" ? "CUSTOM" : dbType.toUpperCase()}
        </div>
        {tables.map((t) => (
          <div
            key={t.name}
            onClick={() => setActiveTable(t)}
            style={{
              display: "flex", alignItems: "center", padding: "0 12px", height: "28px",
              background: activeTable?.name === t.name ? c.surfaceHover : "transparent",
              border: `1px solid ${activeTable?.name === t.name ? c.border : "transparent"}`,
              borderBottom: "none", borderTopLeftRadius: "6px", borderTopRightRadius: "6px",
              fontSize: "12px", cursor: "pointer", color: activeTable?.name === t.name ? c.text : c.textMuted,
              fontWeight: activeTable?.name === t.name ? 600 : 500, marginRight: "2px", transition: "all 0.1s"
            }}
          >
            {t.name}
          </div>
        ))}
      </footer>

      {picker && activeTable && (() => {
        const f = pickerFilter.trim().toLowerCase();
        const shown = picker.rows.filter(r => !f || Object.values(r).some(v => String(v ?? "").toLowerCase().includes(f)));
        const cols = activeTable.columns.map(col => col.name);
        const verb = picker.action === "delete" ? "Delete" : "Update";
        return (
          <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}>
            <div style={{ background: c.surface, border: `1px solid ${c.border}`, borderRadius: "12px", padding: "24px", maxWidth: "860px", width: "92%", maxHeight: "85vh", display: "flex", flexDirection: "column", color: c.text }}>
              <h3 style={{ margin: "0 0 6px", fontSize: "16px" }}>{picker.rows.length} records match. Which one do you want to {picker.action}?</h3>
              <p style={{ margin: "0 0 12px", fontSize: "13px", color: c.textMuted, lineHeight: 1.5 }}>
                Only the row you pick will be changed. The others stay untouched.
              </p>
              <code style={{ display: "block", background: c.bg, border: `1px solid ${c.border}`, borderRadius: "6px", padding: "8px 10px", fontSize: "12px", wordBreak: "break-all", marginBottom: "12px" }}>{picker.sql}</code>
              <input
                value={pickerFilter}
                onChange={(e) => setPickerFilter(e.target.value)}
                placeholder="Filter these rows (e.g. salary, id, any value)..."
                style={{ padding: "8px 10px", marginBottom: "12px", background: c.inputBg, color: c.text, border: `1px solid ${c.border}`, borderRadius: "6px", fontSize: "13px", outline: "none" }}
              />
              <div style={{ overflow: "auto", border: `1px solid ${c.border}`, borderRadius: "8px", flex: 1, minHeight: 0 }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px" }}>
                  <thead>
                    <tr>
                      {cols.map(n => <th key={n} style={{ position: "sticky", top: 0, background: c.surface, textAlign: "left", padding: "8px 10px", borderBottom: `1px solid ${c.border}`, color: c.textMuted, textTransform: "uppercase", fontSize: "11px" }}>{n}</th>)}
                      <th style={{ position: "sticky", top: 0, background: c.surface, borderBottom: `1px solid ${c.border}` }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((r, i) => (
                      <tr key={i}>
                        {cols.map(n => <td key={n} style={{ padding: "6px 10px", borderBottom: `1px solid ${c.border}`, whiteSpace: "nowrap" }}>{r[n] === null || r[n] === undefined ? "NULL" : String(r[n])}</td>)}
                        <td style={{ padding: "6px 10px", borderBottom: `1px solid ${c.border}`, textAlign: "right" }}>
                          <button
                            onClick={() => { const chosen = r; setPicker(null); handleRunCommand(false, chosen); }}
                            style={{ padding: "4px 10px", background: picker.action === "delete" ? c.danger : c.primary, color: "white", border: "none", borderRadius: "6px", cursor: "pointer", fontWeight: 600, fontSize: "12px" }}
                          >
                            {verb} this one
                          </button>
                        </td>
                      </tr>
                    ))}
                    {shown.length === 0 && (
                      <tr><td colSpan={cols.length + 1} style={{ padding: "16px", textAlign: "center", color: c.textMuted }}>No rows match your filter.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "16px" }}>
                <button onClick={() => setPicker(null)} style={{ padding: "8px 16px", background: "transparent", color: c.text, border: `1px solid ${c.border}`, borderRadius: "8px", cursor: "pointer", fontWeight: 600 }}>
                  Cancel
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {pendingConfirm && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}>
          <div style={{ background: c.surface, border: `1px solid ${c.danger}`, borderRadius: "12px", padding: "24px", maxWidth: "480px", width: "90%", color: c.text }}>
            <h3 style={{ margin: "0 0 10px", color: c.danger, fontSize: "16px" }}>Warning: {pendingConfirm.title}</h3>
            <p style={{ margin: "0 0 12px", fontSize: "13px", lineHeight: 1.6, color: c.textMuted }}>{pendingConfirm.message}</p>
            <code style={{ display: "block", background: c.bg, border: `1px solid ${c.border}`, borderRadius: "6px", padding: "10px", fontSize: "12px", wordBreak: "break-all", marginBottom: "18px" }}>{pendingConfirm.sql}</code>
            <div style={{ display: "flex", gap: "12px", justifyContent: "flex-end" }}>
              <button onClick={() => setPendingConfirm(null)} style={{ padding: "8px 16px", background: "transparent", color: c.text, border: `1px solid ${c.border}`, borderRadius: "8px", cursor: "pointer", fontWeight: 600 }}>
                Cancel
              </button>
              <button onClick={() => { setPendingConfirm(null); handleRunCommand(true); }} style={{ padding: "8px 16px", background: c.danger, color: "white", border: "none", borderRadius: "8px", cursor: "pointer", fontWeight: 600 }}>
                Yes, run it
              </button>
            </div>
          </div>
        </div>
      )}

      {showGuide && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: c.overlayBg, zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: c.surface, padding: "30px", borderRadius: "12px", width: "92%", maxWidth: "820px", maxHeight: "88vh", overflowY: "auto", border: `1px solid ${c.border}`, boxShadow: "0 25px 50px -12px rgba(0,0,0,0.5)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
              <h2 style={{ margin: 0, fontSize: "20px", fontWeight: 600 }}>How to use TurtleDB</h2>
              <button onClick={() => setShowGuide(false)} style={{ background: "transparent", border: "none", color: c.textMuted, cursor: "pointer", fontSize: "24px", lineHeight: 1 }}>&times;</button>
            </div>
            
            <GuideContent c={c} />

            <button onClick={() => setShowGuide(false)} style={{ width: "100%", padding: "10px", background: c.primary, color: "white", border: "none", borderRadius: "8px", cursor: "pointer", fontWeight: 600, marginTop: "30px" }}>
              Got it!
            </button>
          </div>
        </div>
      )}

      {searchResults && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: c.overlayBg, zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: c.surface, padding: "24px", borderRadius: "12px", width: "100%", maxWidth: "500px", maxHeight: "80vh", overflowY: "auto", border: `1px solid ${c.border}`, boxShadow: "0 25px 50px -12px rgba(0,0,0,0.5)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
              <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 600 }}>Search Results ({searchResults.length})</h2>
              <button onClick={() => setSearchResults(null)} style={{ background: "transparent", border: "none", color: c.textMuted, cursor: "pointer", fontSize: "24px", lineHeight: 1 }}>&times;</button>
            </div>
            
            {searchResults.length === 0 ? (
              <div style={{ textAlign: "center", color: c.textMuted, padding: "20px" }}>No records found matching "{searchText}"</div>
            ) : (
              <>
                {searchResults.length === 20 && (
                  <div style={{ fontSize: "12px", color: c.textMuted, marginBottom: "10px", textAlign: "center" }}>Showing top 20 results. Use a specific ID for exact matches.</div>
                )}
                {searchResults.map((row, idx) => (
                  <div key={idx} style={{ marginBottom: "20px", padding: "16px", background: c.bg, borderRadius: "8px", border: `1px solid ${c.border}` }}>
                    <h4 style={{ margin: "0 0 12px 0", color: c.primary, fontSize: "14px" }}>Record {idx + 1}</h4>
                    {sortedModalColumns.map(col => (
                      <div key={col.name} style={{ display: "flex", justifyContent: "space-between", borderBottom: `1px solid ${c.border}`, padding: "8px 0", fontSize: "13px" }}>
                        <span style={{ color: c.textMuted, fontWeight: 500 }}>{col.name.toUpperCase()}</span>
                        <span style={{ fontWeight: 600, color: col.is_primary_key ? c.accent : c.text, background: col.is_primary_key ? (isDark ? "rgba(88, 166, 255, 0.1)" : "#ddf4ff") : "transparent", padding: col.is_primary_key ? "2px 6px" : "0", borderRadius: col.is_primary_key ? "4px" : "0" }}>
                          {row[col.name] !== null && row[col.name] !== undefined ? String(row[col.name]) : "NULL"}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
              </>
            )}
            
            <button onClick={() => setSearchResults(null)} style={{ width: "100%", padding: "10px", background: c.primary, color: "white", border: "none", borderRadius: "8px", cursor: "pointer", fontWeight: 600, marginTop: "10px" }}>Close</button>
          </div>
        </div>
      )}

    </div>
  );
}
