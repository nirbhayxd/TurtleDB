// GuideContent.tsx
// Full user guide for TurtleDB. Shown inside the "Guide" popup in App.tsx.

import type { ReactNode } from "react";

type Colors = {
  text: string;
  textMuted: string;
  accent: string;
  danger: string;
  border: string;
  bg: string;
  surface: string;
  primary: string;
};

export default function GuideContent({ c }: { c: Colors }) {
  const codeStyle = {
    background: c.bg,
    border: `1px solid ${c.border}`,
    borderRadius: "4px",
    padding: "1px 6px",
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: "12px",
    color: c.text,
  } as const;

  const Code = ({ children }: { children: ReactNode }) => <code style={codeStyle}>{children}</code>;

  const Section = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
    <section id={id} style={{ marginBottom: "28px" }}>
      <h3 style={{ margin: "0 0 10px", fontSize: "16px", color: c.accent, borderBottom: `1px solid ${c.border}`, paddingBottom: "6px" }}>
        {title}
      </h3>
      <div style={{ color: c.textMuted, fontSize: "13.5px", lineHeight: 1.7 }}>{children}</div>
    </section>
  );

  const P = ({ children }: { children: ReactNode }) => <p style={{ margin: "0 0 10px" }}>{children}</p>;

  const List = ({ items }: { items: ReactNode[] }) => (
    <ul style={{ margin: "0 0 10px", paddingLeft: "20px" }}>
      {items.map((it, i) => (
        <li key={i} style={{ marginBottom: "4px" }}>{it}</li>
      ))}
    </ul>
  );

  const Callout = ({ kind, children }: { kind: "warn" | "info"; children: ReactNode }) => (
    <div
      style={{
        margin: "10px 0 12px",
        padding: "10px 12px",
        borderRadius: "8px",
        fontSize: "13px",
        lineHeight: 1.6,
        border: `1px solid ${kind === "warn" ? c.danger : c.border}`,
        background: kind === "warn" ? `${c.danger}14` : c.bg,
        color: kind === "warn" ? c.danger : c.textMuted,
      }}
    >
      {children}
    </div>
  );

  const Table = ({ head, rows }: { head: string[]; rows: ReactNode[][] }) => (
    <div style={{ overflowX: "auto", margin: "0 0 12px", border: `1px solid ${c.border}`, borderRadius: "8px" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12.5px" }}>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} style={{ textAlign: "left", padding: "8px 10px", background: c.bg, color: c.text, borderBottom: `1px solid ${c.border}` }}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((cell, j) => (
                <td key={j} style={{ padding: "7px 10px", borderBottom: i === rows.length - 1 ? "none" : `1px solid ${c.border}`, verticalAlign: "top" }}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div>
      {/* ---------- Table of contents ---------- */}
      <div style={{ marginBottom: "24px", padding: "12px 14px", background: c.bg, border: `1px solid ${c.border}`, borderRadius: "8px", fontSize: "13px", color: c.textMuted, lineHeight: 1.8 }}>
        <strong style={{ color: c.text }}>In this guide:</strong> 1 Basics · 2 Adding rows · 3 Updating · 4 Deleting · 5 Same-name users · 6 "All" commands ·
        7 Columns · 8 Undo &amp; Redo · 9 Safety rules · 10 Searching &amp; browsing · 11 Cheat sheet · 12 Errors · 13 Limits
      </div>

      {/* ---------- 1 ---------- */}
      <Section id="g-basics" title="1. The basics">
        <P>
          Pick a table from the tabs at the bottom, type a plain-English command in the command bar, and press <Code>Enter</Code> or click{" "}
          <Code>Run Command</Code>. TurtleDB turns your sentence into SQL and runs it on your database. You never have to write SQL.
        </P>
        <List
          items={[
            <>Commands work on the <strong>table that is currently selected</strong>. Switch tabs first if you want another table.</>,
            <>Open <Code>Debug</Code> at the top to see the exact SQL that was run and how many rows it changed.</>,
            <>Column names are the ones you see in the grid header (for example <Code>first_name</Code>, <Code>salary</Code>, <Code>emp_id</Code>). Use them exactly in your command.</>,
            <>The <strong>primary key</strong> (the unique ID column) is used to find rows when you give a number. The <strong>name column</strong> (the first column with "name" in its title) is used when you give a word.</>,
          ]}
        />
        <Callout kind="warn">
          <strong>Always keep a backup.</strong> Commands change your real database. Undo helps with most mistakes, but it cannot replace a backup.
        </Callout>
      </Section>

      {/* ---------- 2 ---------- */}
      <Section id="g-add" title="2. Adding a row">
        <P>Start with <Code>add</Code>, <Code>insert</Code> or <Code>create</Code>, then write each column name followed by its value.</P>
        <Table
          head={["You type", "What happens"]}
          rows={[
            [<Code>add user emp_id 123 first_name john salary 5000</Code>, "Adds one row with those three values."],
            [<Code>insert first_name rahul salary 7000</Code>, "Adds a row; columns you skip are left empty (NULL)."],
            [<Code>create emp_id 15 first_name asha is_active true</Code>, "Adds a row with a true/false value."],
            [<Code>add emp_id 16 firstname meera</Code>, "The underscore is optional: firstname = first_name."],
          ]}
        />
        <P><strong>How values are read</strong></P>
        <List
          items={[
            <><strong>Numbers</strong> (INT, FLOAT, DECIMAL columns): write digits only, like <Code>5000</Code> or <Code>12.5</Code>.</>,
            <><strong>True/false</strong> columns: <Code>true</Code>, <Code>yes</Code> or <Code>1</Code> mean true. Anything else means false.</>,
            <><strong>Text</strong> columns: write one word. Spaces are not supported inside a value, so use <Code>john_smith</Code> style or a single word.</>,
            <>Everything you type is converted to <strong>lowercase</strong>, so <Code>John</Code> is saved as <Code>john</Code>.</>,
            <>The characters <Code>, ; : ' " ! ?</Code> are removed from your command before it runs.</>,
            <>Filler words <Code>to</Code>, <Code>is</Code>, <Code>=</Code>, <Code>with</Code>, <Code>as</Code> are skipped, so <Code>add first_name is john</Code> also works.</>,
          ]}
        />
        <Callout kind="info">
          You must mention at least one real column name. If none is found you will see "No columns found."
        </Callout>
      </Section>

      {/* ---------- 3 ---------- */}
      <Section id="g-update" title="3. Updating a row">
        <P>
          Start with <Code>set</Code>, <Code>change</Code>, <Code>update</Code> or <Code>modify</Code>. Say which column, which row (after{" "}
          <Code>of</Code>, <Code>for</Code> or <Code>where</Code>), and the new value (after <Code>to</Code> or <Code>=</Code>).
        </P>
        <Table
          head={["You type", "What happens"]}
          rows={[
            [<Code>set salary of 13 to 5000</Code>, "Row with ID 13 gets salary 5000."],
            [<Code>change salary for 13 to 6000</Code>, "Same thing with different words."],
            [<Code>update salary of user 13 to 7000</Code>, <>The words <Code>user</Code>, <Code>employee</Code> and <Code>id</Code> before the ID are ignored.</>],
            [<Code>set salary of nirbhay to 8000</Code>, "Finds the row whose name is nirbhay. If several match you pick one (see section 5)."],
            [<Code>set is_active of 13 to true</Code>, "Sets a true/false column."],
            [<Code>set salary of all to 5000</Code>, "Changes every row. A warning appears first (see section 6)."],
            [<Code>set salary of all nirbhay to 5000</Code>, "Changes every row named nirbhay, after a warning."],
          ]}
        />
        <List
          items={[
            <>One command changes <strong>one column</strong>. To change two columns, run two commands.</>,
            <>The <strong>name column</strong> and the <strong>primary key column</strong> cannot be changed with a command.</>,
            <>If the new value is the same as the old one, you will see "0 rows were changed". That is normal and nothing is broken.</>,
          ]}
        />
      </Section>

      {/* ---------- 4 ---------- */}
      <Section id="g-delete" title="4. Deleting a row">
        <P>Start with <Code>delete</Code>, <Code>remove</Code> or <Code>drop</Code>, then give an ID number or a name.</P>
        <Table
          head={["You type", "What happens"]}
          rows={[
            [<Code>delete 13</Code>, "Deletes the row whose primary key is 13. Safest option."],
            [<Code>delete user 13</Code>, "Same. The words user / employee / id are ignored."],
            [<Code>remove id 13</Code>, "Same."],
            [<Code>delete nirbhay</Code>, "Deletes the row named nirbhay. If several share the name, a list opens so you choose one."],
            [<Code>delete john smith</Code>, "Names with spaces work here: it looks for the name \"john smith\"."],
            [<Code>delete all nirbhay</Code>, "Deletes every row named nirbhay, after a warning."],
            [<Code>delete all</Code>, "Deletes every row in the table, after a warning."],
          ]}
        />
        <List
          items={[
            <>A number is treated as an <strong>ID</strong>. A word is treated as a <strong>name</strong>.</>,
            <>Name matching ignores upper/lower case, so <Code>nirbhay</Code> also finds <Code>Nirbhay</Code>.</>,
            <>If nothing matches you will see "No matching record found" and nothing is changed.</>,
            <>Every delete can be undone with the Undo arrow (see section 8).</>,
          ]}
        />
      </Section>

      {/* ---------- 5 ---------- */}
      <Section id="g-same" title="5. Several people with the same name">
        <P>
          If you run <Code>delete nirbhay</Code> or <Code>set salary of nirbhay to 5000</Code> and more than one row has that name, TurtleDB will{" "}
          <strong>not</strong> guess. Nothing is changed. Instead, a window opens that lists every matching row with all its columns.
        </P>
        <List
          items={[
            <>Use the <strong>filter box</strong> to narrow the list by any value (ID, salary, and so on).</>,
            <>Click <strong>Delete this one</strong> (or <strong>Update this one</strong>) on the row you mean. Only that row changes.</>,
            <>Click <strong>Cancel</strong> to close the window without changing anything.</>,
            <>The list shows up to <strong>100</strong> rows. If more than 100 match, you are asked to be more specific, for example by using the ID.</>,
          ]}
        />
        <Callout kind="info">
          Tip: the fastest and safest way to hit exactly one row is always the ID, for example <Code>delete 13</Code>.
        </Callout>
      </Section>

      {/* ---------- 6 ---------- */}
      <Section id="g-all" title='6. Changing many rows with "all"'>
        <P>
          Add the word <Code>all</Code> (or <Code>every</Code> / <Code>everything</Code>) when you really want to change many rows at once. TurtleDB first counts
          the rows, then shows a red warning with the exact command. Nothing happens until you click <strong>Yes, run it</strong>.
        </P>
        <Table
          head={["Command", "Effect"]}
          rows={[
            [<Code>delete all</Code>, "Deletes the ENTIRE table's rows."],
            [<Code>delete all nirbhay</Code>, "Deletes every row with that name."],
            [<Code>delete everything</Code>, "Same as delete all."],
            [<Code>set salary of all to 5000</Code>, "Updates the ENTIRE table."],
            [<Code>set salary of all nirbhay to 5000</Code>, "Updates every row with that name."],
          ]}
        />
        <Table
          head={["Size limit", "Why"]}
          rows={[
            ["Bulk delete: up to 20,000 rows", "Undo can fully restore this many rows safely."],
            ["Bulk update: up to 2,000 rows", "Undo restores each row one by one."],
            ["Bulk update needs a primary key", "Without a key Undo cannot tell which row is which, so it refuses."],
          ]}
        />
        <Callout kind="warn">
          Above these limits TurtleDB refuses the command and changes nothing. Take a database backup and use your own SQL tool for jobs that big.
        </Callout>
      </Section>

      {/* ---------- 7 ---------- */}
      <Section id="g-columns" title="7. Adding and removing columns">
        <P><strong>Add a column</strong>: <Code>add column</Code> or <Code>create column</Code>, then the new name, then an optional type.</P>
        <Table
          head={["You type", "What happens"]}
          rows={[
            [<Code>add column age</Code>, "Adds a text column (VARCHAR(255)) because no type was given."],
            [<Code>create column age INT</Code>, "Adds a whole-number column."],
            [<Code>add new column city VARCHAR(100)</Code>, "Adds a text column up to 100 characters."],
            [<Code>add column joined DATE</Code>, "Adds a date column."],
            [<Code>add column bonus FLOAT</Code>, "Adds a decimal-number column."],
            [<Code>add column active BOOLEAN</Code>, "Adds a true/false column."],
          ]}
        />
        <P>Common types: <Code>INT</Code>, <Code>BIGINT</Code>, <Code>FLOAT</Code>, <Code>NUMERIC</Code>, <Code>TEXT</Code>, <Code>VARCHAR(n)</Code>, <Code>BOOLEAN</Code>, <Code>DATE</Code>, <Code>TIMESTAMP</Code>. The exact list depends on your database (PostgreSQL, MySQL or SQLite).</P>
        <P><strong>Remove a column</strong>: <Code>drop column</Code>, <Code>delete column</Code> or <Code>remove column</Code>, then the column name.</P>
        <Table
          head={["You type", "What happens"]}
          rows={[
            [<Code>drop column age</Code>, "Removes the age column and all its values, after a warning."],
            [<Code>remove column city</Code>, "Same."],
          ]}
        />
        <List
          items={[
            <>Before the column is removed, TurtleDB saves every value in it. <strong>Undo recreates the column and puts the values back.</strong></>,
            <>The <strong>primary key column</strong> and a table's <strong>only column</strong> cannot be dropped.</>,
            <>Tables with more than <strong>5,000 rows</strong> are refused, because Undo could not restore them safely.</>,
            <>Undo restores the name, type and values. It does not restore defaults, constraints or indexes.</>,
            <>If a column with that name already exists you will see an error when adding it.</>,
          ]}
        />
      </Section>

      {/* ---------- 8 ---------- */}
      <Section id="g-undo" title="8. Undo and Redo">
        <P>Use the curved arrows at the top left. Undo reverses the most recent change. Redo applies it again.</P>
        <Table
          head={["Action", "Undo does"]}
          rows={[
            ["Add a row", "Deletes that row."],
            ["Update a row", "Puts the old value back."],
            ["Delete a row", "Inserts the row again."],
            ["Delete all / update all", "Restores every affected row (within the size limits)."],
            ["Add a column", "Drops the column."],
            ["Drop a column", "Recreates the column and restores its values."],
          ]}
        />
        <List
          items={[
            <>History is kept <strong>per table</strong> and is cleared when you switch tables, disconnect or close the app.</>,
            <>If Undo or Redo stops halfway (for example the connection drops) it tells you which step failed. Click the arrow again to continue from that step.</>,
            <>If other people change the same rows while you work, Undo may not match their changes. You will see a warning when this is detected.</>,
          ]}
        />
        <Callout kind="warn">
          Undo is a safety net, not a backup. It only knows about changes made in this session through TurtleDB.
        </Callout>
      </Section>

      {/* ---------- 9 ---------- */}
      <Section id="g-safety" title="9. Built-in safety rules">
        <Table
          head={["Situation", "What TurtleDB does"]}
          rows={[
            ["Name matches several rows", "Nothing runs. You choose one row from a list."],
            ["More than 100 rows match a name", "Blocked. Use the ID or be more specific."],
            ["Command uses \"all\"", "Counts rows, shows a red warning, waits for your confirmation."],
            ["Drop a column", "Shows a red warning first, saves values for Undo."],
            ["Drop the primary key or the only column", "Blocked."],
            ["Too many rows to undo safely", "Blocked. Nothing is changed."],
            ["Nothing matches", "Reports \"No matching record\". Nothing is changed."],
            ["Single-row change", "Limited to exactly one row at the database level, even if the table has duplicates."],
          ]}
        />
        <P>
          These guards help, but you remain responsible for every command. Read the command shown in the warning window before you confirm it, and check
          which database and table you are connected to.
        </P>
      </Section>

      {/* ---------- 10 ---------- */}
      <Section id="g-browse" title="10. Searching and browsing">
        <List
          items={[
            <><strong>Tabs</strong> at the bottom switch between tables. The green dot shows you are connected.</>,
            <><strong>Pages</strong>: the grid shows 50 rows at a time. Use the page controls under the grid to move on.</>,
            <><strong>Search</strong>: click the magnifier icon at the bottom right, type a name or ID, and press <Code>Enter</Code>. A window lists up to 20 matches and shows the primary key so identical names can be told apart.</>,
            <><strong>Debug</strong> (top bar): shows every SQL statement TurtleDB ran, in green for success and red for errors.</>,
            <><strong>Sun / moon</strong> switch (top right): changes between light and dark mode.</>,
            <><strong>Disconnect</strong>: returns to the database selection screen. Undo history is cleared.</>,
          ]}
        />
      </Section>

      {/* ---------- 11 ---------- */}
      <Section id="g-cheat" title="11. Cheat sheet">
        <Table
          head={["I want to...", "Type"]}
          rows={[
            ["Add a person", <Code>add emp_id 20 first_name sara salary 4500</Code>],
            ["Change one person's salary by ID", <Code>set salary of 20 to 4800</Code>],
            ["Change one person's salary by name", <Code>set salary of sara to 4800</Code>],
            ["Turn a true/false column on", <Code>set is_active of 20 to true</Code>],
            ["Delete one person by ID", <Code>delete 20</Code>],
            ["Delete one person by name", <Code>delete sara</Code>],
            ["Delete everyone with a name", <Code>delete all sara</Code>],
            ["Empty the whole table", <Code>delete all</Code>],
            ["Give everyone the same value", <Code>set salary of all to 1000</Code>],
            ["Add a column", <Code>add column city VARCHAR(100)</Code>],
            ["Remove a column", <Code>drop column city</Code>],
            ["Reverse my last change", "Click the Undo arrow"],
          ]}
        />
      </Section>

      {/* ---------- 12 ---------- */}
      <Section id="g-errors" title="12. Messages you may see">
        <Table
          head={["Message", "What it means / what to do"]}
          rows={[
            ["Could not understand the action.", <>Start with add / insert / create, set / change / update / modify, or delete / remove / drop.</>],
            ["Please select a table first.", "Click a table tab at the bottom."],
            ["No columns found.", "In an add command, include at least one real column name."],
            ["No column to update.", "Name the column you want to change (not the name or ID column)."],
            ["No new value found.", <>Put the value after <Code>to</Code>, for example <Code>set salary of 13 to 5000</Code>.</>],
            ["No target row identified.", <>Say which row: <Code>of 13</Code> or <Code>of sara</Code>.</>],
            ["Who to delete?", <>Add an ID or a name: <Code>delete 13</Code>.</>],
            ["Value 'x' is not a valid number.", "That column holds numbers. Type digits only."],
            ["No matching record found.", "Nothing matched. Check the ID or name in the grid. Nothing was changed."],
            ["Safety Block: ...", "TurtleDB refused the command to protect your data. The message says why. Nothing was changed."],
            ["0 rows were changed", "The row matched but the value was already the same."],
            ["Undo stopped at step X", "Something failed midway. Fix the cause (for example reconnect) and click Undo again to continue."],
          ]}
        />
      </Section>

      {/* ---------- 13 ---------- */}
      <Section id="g-limits" title="13. What is not supported">
        <List
          items={[
            <>Raw SQL typed into the command bar is not supported. Use the plain-English commands above.</>,
            <>Values with <strong>spaces</strong> (for example a full name in an add or update command). Use one word such as <Code>john_smith</Code>. The one exception is <Code>delete</Code>, which accepts names with spaces.</>,
            <>Text is saved in <strong>lowercase</strong>.</>,
            <>One column per update command.</>,
            <>Renaming columns, changing column types, dropping or creating whole tables and databases. These can never be undone by TurtleDB, so they are not offered.</>,
            <>Working on more than one table in a single command.</>,
            <>Changing the name column or the primary key column with a command.</>,
          ]}
        />
        <P>
          For anything not listed here, use your database's own tools, and always take a backup first.
        </P>
      </Section>
    </div>
  );
}
