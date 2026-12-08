import { useState, useMemo, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { AgGridReact } from "ag-grid-react";
import type { Table } from "./types";

import "ag-grid-community/styles/ag-grid.css";
import "ag-grid-community/styles/ag-theme-alpine.css";
import "./App.css";

type DbType = "postgres" | "mysql" | "sqlite" | "custom";
type Theme = "light" | "dark";
type SqlHistory = { undoQuery: string, redoQuery: string };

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

  // --- TERMS & CONDITIONS ---
  const [agreed, setAgreed] = useState(false);

  // --- CONNECTION FLOW STATE ---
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

  // --- WORKSPACE STATE ---
  const [tables, setTables] = useState<Table[]>([]);
  const [activeTable, setActiveTable] = useState<Table | null>(null);
  const [gridData, setGridData] = useState<any[]>([]);
  const [page, setPage] = useState(0);
  const [pageSize] = useState(50); // Removed setPageSize as it wasn't used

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

  // --- CONNECTION HANDLERS ---
  const handleSelectDb = (type: DbType) => {
    setDbType(type);
    setError("");
    
    setHost(""); setPort(""); setUser(""); setPassword(""); setDbName(""); setSqlitePath(""); setCustomUrl("");

    if (type === "postgres") setPort("5432");
    else if (type === "mysql") setPort("3306");

    setView("login-form");
  };

  // Auto-parse Custom URL
  useEffect(() => {
    if (dbType === "custom" && customUrl) {
      try {
        const url = new URL(customUrl);
        setHost(url.hostname);
        setPort(url.port);
        setUser(url.username);
        setPassword(url.password);
        setDbName(url.pathname.replace("/", ""));
      } catch (e) {
        // Ignore parsing errors while typing
      }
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

  // --- WORKSPACE LOGIC ---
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
    } catch (e) {
      console.error(e);
    }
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
  }, [activeTable, isConnected]);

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
    } catch (e) {
      alert("Search error: " + e);
    }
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
      setDebugLog(prev => [...prev, { time, type: 'info', query: `${query} (${rowsAffected} rows affected)` }]);
      return rowsAffected;
    } catch (e) {
      setDebugLog(prev => [...prev, { time, type: 'error', query: `${query} | ERROR: ${e}` }]);
      throw e;
    }
  };

  const parseInstruction = (text: string): string => {
    if (!activeTable) throw new Error("Please select a table first.");
    const cleanText = text.toLowerCase().replace(/[.,;:'"!?]/g, "").trim();
    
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
      let target = words.filter(w => !["delete", "remove", "drop", "user", "employee", "id", "where"].includes(w)).join(" ").trim();
      if (!target) throw new Error("Who to delete?");
      const isNum = !isNaN(Number(target));
      return `DELETE FROM ${activeTable.name} WHERE ${isNum ? `${pkCol} = ${target}` : `${nameCol} = '${target}'`};`;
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
      
      if (!targetRow) throw new Error("No target row identified.");
      
      const isNumTarget = !isNaN(Number(targetRow));
      return `UPDATE ${activeTable.name} SET ${targetCol.name} = ${formatValue(newValueRaw, targetCol.name)} WHERE ${isNumTarget ? `${pkCol} = ${targetRow}` : `${nameCol} = '${targetRow}'`};`;
    }

    throw new Error("Could not parse instruction.");
  };

  const handleRunCommand = async () => {
    if (!command.trim() || !configStr || !activeTable) return;
    setCommandOutput(null);

    try {
      const sqlQuery = parseInstruction(command);
      const pkCol = activeTable.columns.find(c => c.is_primary_key)?.name || "id";

      if ((sqlQuery.toUpperCase().startsWith("DELETE") || sqlQuery.toUpperCase().startsWith("UPDATE")) && 
          !sqlQuery.includes(`${pkCol} =`)) {
        
        const selectQuery = sqlQuery
            .replace(/^DELETE/i, "SELECT *")
            .replace(/^UPDATE.*?WHERE/i, `SELECT * FROM ${activeTable.name} WHERE`);
        
        const matchingRows = await invoke<any[]>("query_rows", {
          config: { engine: dbType === "custom" ? "postgres" : dbType, url: configStr },
          table: activeTable,
          query: selectQuery
        });

        if (matchingRows.length > 1) {
          throw new Error(`Safety Block: Found ${matchingRows.length} records named this. To prevent accidental mass-deletion, please use the specific ID instead (e.g., "delete 13").`);
        }
      }

      let undoQuery = "";
      if (sqlQuery.toUpperCase().startsWith("DELETE")) {
        const selectQuery = sqlQuery.replace(/^DELETE/i, "SELECT *");
        const rows = await invoke<any[]>("query_rows", {
          config: { engine: dbType === "custom" ? "postgres" : dbType, url: configStr },
          table: activeTable,
          query: selectQuery
        });
        
        if (rows.length > 0) {
          const cols = Object.keys(rows[0]);
          const vals = cols.map(c => {
             const val = rows[0][c];
             if (val === null || val === undefined) return 'NULL';
             return typeof val === 'string' ? `'${val.replace(/'/g, "''")}'` : val;
          });
          undoQuery = `INSERT INTO ${activeTable.name} (${cols.join(", ")}) VALUES (${vals.join(", ")});`;
        }
      } 
      else if (sqlQuery.toUpperCase().startsWith("UPDATE")) {
        const selectQuery = sqlQuery.replace(/^UPDATE\s+\w+\s+SET\s+.+?\s+WHERE/i, "SELECT * FROM " + activeTable.name + " WHERE");
        const rows = await invoke<any[]>("query_rows", {
          config: { engine: dbType === "custom" ? "postgres" : dbType, url: configStr },
          table: activeTable,
          query: selectQuery
        });
        
        if (rows.length > 0) {
          const oldRow = rows[0];
          const setClauses = activeTable.columns
             .filter(c => c.name !== pkCol)
             .map(c => {
                const val = oldRow[c.name];
                return `${c.name} = ${val === null || val === undefined ? 'NULL' : (typeof val === 'string' ? `'${val.replace(/'/g, "''")}'` : val)}`;
             })
             .join(", ");
          undoQuery = `UPDATE ${activeTable.name} SET ${setClauses} WHERE ${pkCol} = ${oldRow[pkCol]};`;
        }
      }
      else if (sqlQuery.toUpperCase().startsWith("INSERT")) {
        const pkIndex = activeTable.columns.findIndex(c => c.name === pkCol);
        const valuesMatch = sqlQuery.match(/VALUES\s*\((.*?)\)/i);
        if (valuesMatch) {
          const vals = valuesMatch[1].split(",").map(v => v.trim());
          if (vals[pkIndex]) {
             undoQuery = `DELETE FROM ${activeTable.name} WHERE ${pkCol} = ${vals[pkIndex]};`;
          }
        }
      }

      const rowsAffected = await logAndExecute(sqlQuery);
      
      if (rowsAffected === 0 && (sqlQuery.toUpperCase().startsWith("DELETE") || sqlQuery.toUpperCase().startsWith("UPDATE"))) {
        throw new Error("Command executed, but 0 rows matched.");
      }

      if (undoQuery) {
        setUndoStack(prev => [...prev, { undoQuery, redoQuery: sqlQuery }]);
        setRedoStack([]);
      }

      setCommandOutput({ type: "success", msg: `Executed on DB: ${sqlQuery}` });
      setCommand("");
      
      fetchTableData(activeTable, page, pageSize, "");

    } catch (e) {
      setCommandOutput({ type: "error", msg: String(e) });
    }
  };

  const handleUndo = async () => {
    if (undoStack.length === 0 || !activeTable) return;
    const item = undoStack[undoStack.length - 1];
    
    try {
      await logAndExecute(item.undoQuery);
      setUndoStack(prev => prev.slice(0, -1));
      setRedoStack(prev => [...prev, item]);
      fetchTableData(activeTable, page, pageSize, "");
      setCommandOutput({ type: "success", msg: `Reverted: ${item.undoQuery}` });
    } catch (e) {
      alert("Undo failed: " + e);
    }
  };

  const handleRedo = async () => {
    if (redoStack.length === 0 || !activeTable) return;
    const item = redoStack[redoStack.length - 1];
    
    try {
      await logAndExecute(item.redoQuery);
      setRedoStack(prev => prev.slice(0, -1));
      setUndoStack(prev => [...prev, item]);
      fetchTableData(activeTable, page, pageSize, "");
      setCommandOutput({ type: "success", msg: `Re-applied: ${item.redoQuery}` });
    } catch (e) {
      alert("Redo failed: " + e);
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
      <div className="app-shell" data-theme={theme} style={{ background: c.bg, color: c.text, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ position: "absolute", top: "20px", right: "20px" }}>
          <ThemeToggle isDark={isDark} onToggle={() => setTheme(isDark ? "light" : "dark")} />
        </div>
        
        <div style={{ background: c.surface, padding: "40px", borderRadius: "16px", width: "100%", maxWidth: "700px", border: `1px solid ${c.border}`, boxShadow: "0 20px 40px -10px rgba(0,0,0,0.3)" }}>
          <h1 style={{ marginTop: 0, fontSize: "24px", fontWeight: 700, textAlign: "center" }}>Terms & Privacy Policy</h1>
          <p style={{ textAlign: "center", color: c.textMuted, marginBottom: "24px", fontSize: "14px" }}>Please read carefully before using DB Studio.</p>
          
          <div style={{ height: "300px", overflowY: "auto", background: c.bg, border: `1px solid ${c.border}`, borderRadius: "8px", padding: "20px", fontSize: "13px", color: c.textMuted, marginBottom: "24px", lineHeight: 1.7 }}>
            
            <p><strong>1. Data Security & Privacy:</strong> This application connects directly to your database. We do not intercept, store, or transmit your database credentials or data to any external servers. All actions are performed locally on your machine. Your credentials are only stored in your local system's memory for the duration of the session.</p>
            
            <p><strong>2. Destructive Actions & Liability:</strong> <strong style={{ color: c.danger }}>If you deleted your database while running command using this app we are not responsible for it.</strong> You are solely responsible for any commands executed through this application. Using commands like <code>DELETE</code>, <code>DROP</code>, or <code>UPDATE</code> will permanently modify your database. <strong>Create backup of database is important</strong> before performing any destructive operations.</p>
            
            <p><strong>3. Natural Language Processing (NLP) Risks:</strong> The app uses an intelligent parser to convert natural language into SQL. While we have built-in safety guards (like blocking mass deletions by name), AI can still misinterpret instructions. Always review the generated SQL in the console before executing it.</p>
            
            <p><strong>4. No Warranty:</strong> This software is provided "AS IS", without warranty of any kind, express or implied, including but not limited to the warranties of merchantability, fitness for a particular purpose, and noninfringement. In no event shall the authors or copyright holders be liable for any claim, damages, or other liability arising from, out of, or in connection with the software or the use or other dealings in the software.</p>
            
            <p><strong>5. Authorized Access:</strong> By agreeing, you acknowledge that you are authorized to access the database you are connecting to and that you understand the risks of executing raw SQL or NLP-generated commands.</p>

          </div>

          <div style={{ display: "flex", gap: "12px", justifyContent: "flex-end" }}>
            <button 
              onClick={() => getCurrentWindow().close()} 
              style={{ padding: "10px 20px", background: "transparent", color: c.danger, border: `1px solid ${c.danger}`, borderRadius: "8px", cursor: "pointer", fontWeight: 600 }}
            >
              Reject & Close
            </button>
            <button 
              onClick={() => setAgreed(true)} 
              style={{ padding: "10px 20px", background: c.primary, color: "white", border: "none", borderRadius: "8px", cursor: "pointer", fontWeight: 600 }}
            >
              I Agree
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- RENDER: DB SELECTION GRID ---
  if (!isConnected && view === "select-db") {
    return (
      <div className="app-shell" data-theme={theme} style={{ background: c.bg, color: c.text, display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
        <div style={{ position: "absolute", top: "20px", right: "20px" }}>
          <ThemeToggle isDark={isDark} onToggle={() => setTheme(isDark ? "light" : "dark")} />
        </div>

        <div style={{ width: "100%", maxWidth: "900px", padding: "20px" }}>
          <h1 style={{ textAlign: "center", marginBottom: "10px", fontSize: "32px", fontWeight: 800, letterSpacing: "-1px" }}>Select Database Engine</h1>
          <p style={{ textAlign: "center", color: c.textMuted, marginBottom: "50px", fontSize: "15px" }}>Choose the type of database you want to connect to.</p>
          
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "20px" }}>
            {/* PostgreSQL */}
            <div 
              onClick={() => handleSelectDb("postgres")} 
              onMouseEnter={(e) => { e.currentTarget.style.transform = "translateY(-4px)"; e.currentTarget.style.borderColor = c.accent; }}
              onMouseLeave={(e) => { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.borderColor = c.border; }}
              style={{ background: c.surface, border: `1px solid ${c.border}`, borderRadius: "16px", padding: "30px 20px", cursor: "pointer", textAlign: "center", transition: "all 0.2s ease", boxShadow: "0 4px 6px rgba(0,0,0,0.05)" }}>
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#336791" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: "16px" }}><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm-1-13h2v6h-2zm0 8h2v2h-2z"/></svg>
              <h3 style={{ margin: 0, fontSize: "18px", fontWeight: 600 }}>PostgreSQL</h3>
            </div>

            {/* MySQL */}
            <div 
              onClick={() => handleSelectDb("mysql")} 
              onMouseEnter={(e) => { e.currentTarget.style.transform = "translateY(-4px)"; e.currentTarget.style.borderColor = c.accent; }}
              onMouseLeave={(e) => { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.borderColor = c.border; }}
              style={{ background: c.surface, border: `1px solid ${c.border}`, borderRadius: "16px", padding: "30px 20px", cursor: "pointer", textAlign: "center", transition: "all 0.2s ease", boxShadow: "0 4px 6px rgba(0,0,0,0.05)" }}>
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#00758F" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: "16px" }}><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm-1-13h2v6h-2zm0 8h2v2h-2z"/></svg>
              <h3 style={{ margin: 0, fontSize: "18px", fontWeight: 600 }}>MySQL / MariaDB</h3>
            </div>

            {/* SQLite */}
            <div 
              onClick={() => handleSelectDb("sqlite")} 
              onMouseEnter={(e) => { e.currentTarget.style.transform = "translateY(-4px)"; e.currentTarget.style.borderColor = c.accent; }}
              onMouseLeave={(e) => { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.borderColor = c.border; }}
              style={{ background: c.surface, border: `1px solid ${c.border}`, borderRadius: "16px", padding: "30px 20px", cursor: "pointer", textAlign: "center", transition: "all 0.2s ease", boxShadow: "0 4px 6px rgba(0,0,0,0.05)" }}>
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#003B57" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: "16px" }}><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm-1-13h2v6h-2zm0 8h2v2h-2z"/></svg>
              <h3 style={{ margin: 0, fontSize: "18px", fontWeight: 600 }}>SQLite</h3>
            </div>

            {/* Custom Connection */}
            <div 
              onClick={() => handleSelectDb("custom")} 
              onMouseEnter={(e) => { e.currentTarget.style.transform = "translateY(-4px)"; e.currentTarget.style.borderColor = c.accent; }}
              onMouseLeave={(e) => { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.borderColor = c.border; }}
              style={{ background: c.surface, border: `1px solid ${c.border}`, borderRadius: "16px", padding: "30px 20px", cursor: "pointer", textAlign: "center", transition: "all 0.2s ease", boxShadow: "0 4px 6px rgba(0,0,0,0.05)" }}>
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke={c.accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: "16px" }}><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>
              <h3 style={{ margin: 0, fontSize: "18px", fontWeight: 600 }}>Custom URL</h3>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- RENDER: LOGIN FORM ---
  if (!isConnected && view === "login-form") {
    return (
      <div className="app-shell" data-theme={theme} style={{ background: c.bg, color: c.text, display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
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
    );
  }

  // --- RENDER: WORKSPACE ---
  return (
    <div className="app-shell" data-theme={theme} style={{ background: c.bg, color: c.text }}>
      
      <div style={{ display: "flex", alignItems: "center", height: "48px", padding: "0 16px", borderBottom: `1px solid ${c.border}`, background: c.surface }}>
        
        <button 
          onClick={() => setShowGuide(true)} 
          style={{ background: "transparent", border: "none", color: c.textMuted, cursor: "pointer", fontSize: "13px", fontWeight: 500, marginRight: "24px", display: "flex", alignItems: "center", gap: "6px" }}
        >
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
        <div className={`grid-custom ${isDark ? "ag-theme-alpine-dark" : "ag-theme-alpine"}`} style={{ height: "100%", width: "100%" }}>
          {activeTable ? (
            <AgGridReact
              key={activeTable.name}
              rowData={gridData}
              columnDefs={columnDefs}
              getRowId={(params) => params.data.id}
              rowHeight={36}
              headerHeight={40}
              rowSelection="multiple"
              singleClickEdit={true}
              stopEditingWhenCellsLoseFocus={true}
              defaultColDef={{ 
                editable: true, 
                resizable: true,
                flex: 1, 
                minWidth: 120
              }}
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
          
          <button onClick={handleRunCommand} style={{ padding: "0 20px", height: "40px", background: c.primary, color: "white", border: "none", borderRadius: "8px", cursor: "pointer", fontWeight: 600, fontSize: "13px" }}>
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
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: "40px",
                height: "40px",
                background: isSearchOpen ? c.inputBg : "transparent",
                border: `1px solid ${isSearchOpen ? c.border : "transparent"}`,
                borderRadius: isSearchOpen ? "0 8px 8px 0" : "8px",
                color: isSearchOpen ? c.text : c.textMuted,
                cursor: "pointer",
                transition: "all 0.3s ease"
              }}
            >
              <SearchIcon />
            </button>
          </div>

        </div>
        
        {commandOutput && (
          <div style={{ 
            color: commandOutput.type === "error" ? c.danger : c.success, 
            fontSize: "12px", 
            fontFamily: "'JetBrains Mono', monospace", 
            padding: "8px 12px", 
            background: commandOutput.type === "error" ? c.dangerBg : (isDark ? "rgba(35, 134, 54, 0.1)" : "#dafbe1"),
            borderRadius: "6px",
            border: `1px solid ${commandOutput.type === "error" ? c.danger : c.success}30`,
            whiteSpace: "pre-wrap" 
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
              display: "flex",
              alignItems: "center",
              padding: "0 12px",
              height: "28px",
              background: activeTable?.name === t.name ? c.surfaceHover : "transparent",
              border: `1px solid ${activeTable?.name === t.name ? c.border : "transparent"}`,
              borderBottom: "none",
              borderTopLeftRadius: "6px",
              borderTopRightRadius: "6px",
              fontSize: "12px",
              cursor: "pointer",
              color: activeTable?.name === t.name ? c.text : c.textMuted,
              fontWeight: activeTable?.name === t.name ? 600 : 500,
              marginRight: "2px",
              transition: "all 0.1s"
            }}
          >
            {t.name}
          </div>
        ))}
      </footer>

      {showGuide && (
        <div style={{ 
          position: "fixed", top: 0, left: 0, right: 0, bottom: 0, 
          background: c.overlayBg, zIndex: 1000, 
          display: "flex", alignItems: "center", justifyContent: "center" 
        }}>
          <div style={{ 
            background: c.surface, padding: "30px", borderRadius: "12px", 
            width: "100%", maxWidth: "600px", maxHeight: "80vh", overflowY: "auto", 
            border: `1px solid ${c.border}`, boxShadow: "0 25px 50px -12px rgba(0,0,0,0.5)" 
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
              <h2 style={{ margin: 0, fontSize: "20px", fontWeight: 600 }}>How to use DB Studio</h2>
              <button onClick={() => setShowGuide(false)} style={{ background: "transparent", border: "none", color: c.textMuted, cursor: "pointer", fontSize: "24px", lineHeight: 1 }}>&times;</button>
            </div>
            
            <div style={{ display: "flex", flexDirection: "column", gap: "20px", fontSize: "14px", lineHeight: "1.6" }}>
              <div>
                <h4 style={{ margin: "0 0 5px 0", color: c.accent }}>1. Natural Language Commands</h4>
                <p style={{ margin: 0, color: c.textMuted }}>Use the bottom command bar to modify data. You don't need to know SQL.</p>
                <ul style={{ margin: "5px 0 0 0", paddingLeft: "20px", color: c.textMuted }}>
                  <li><code>add user emp_id 123 first_name John salary 5000</code></li>
                  <li><code>set salary of John to 6000</code></li>
                  <li><code>delete John</code></li>
                  <li><code>create column age INT</code></li>
                </ul>
                <p style={{ margin: "10px 0 0 0", color: c.danger, fontSize: "12px", fontWeight: "bold" }}>
                  ⚠️ Warning: If multiple people share the same name, use their ID instead (e.g., <code>delete user 123</code>).
                </p>
              </div>

              <div>
                <h4 style={{ margin: "0 0 5px 0", color: c.accent }}>2. Searching the Database</h4>
                <p style={{ margin: 0, color: c.textMuted }}>Click the search icon at the bottom right, type a name or ID, and press Enter. The popup will show the Primary Key (ID) at the top so you can tell identical names apart.</p>
              </div>
            </div>

            <button onClick={() => setShowGuide(false)} style={{ 
              width: "100%", padding: "10px", background: c.primary, color: "white", 
              border: "none", borderRadius: "8px", cursor: "pointer", fontWeight: 600, marginTop: "30px"
            }}>
              Got it!
            </button>
          </div>
        </div>
      )}

      {searchResults && (
        <div style={{ 
          position: "fixed", top: 0, left: 0, right: 0, bottom: 0, 
          background: c.overlayBg, zIndex: 1000, 
          display: "flex", alignItems: "center", justifyContent: "center" 
        }}>
          <div style={{ 
            background: c.surface, padding: "24px", borderRadius: "12px", 
            width: "100%", maxWidth: "500px", maxHeight: "80vh", overflowY: "auto", 
            border: `1px solid ${c.border}`, boxShadow: "0 25px 50px -12px rgba(0,0,0,0.5)" 
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
              <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 600 }}>Search Results ({searchResults.length})</h2>
              <button onClick={() => setSearchResults(null)} style={{ background: "transparent", border: "none", color: c.textMuted, cursor: "pointer", fontSize: "24px", lineHeight: 1 }}>&times;</button>
            </div>
            
            {searchResults.length === 0 ? (
              <div style={{ textAlign: "center", color: c.textMuted, padding: "20px" }}>
                No records found matching "{searchText}"
              </div>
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
                        <span style={{ 
                          fontWeight: 600, 
                          color: col.is_primary_key ? c.accent : c.text, 
                          background: col.is_primary_key ? (isDark ? "rgba(88, 166, 255, 0.1)" : "#ddf4ff") : "transparent",
                          padding: col.is_primary_key ? "2px 6px" : "0", borderRadius: col.is_primary_key ? "4px" : "0"
                        }}>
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
