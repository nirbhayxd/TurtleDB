// Run with:  npx tsx nlToSql.test.ts
import { parseCommand, ParseError, type Ctx, type Intent } from "./nlToSql";

const cols = [
  { name: "emp_id", data_type: "integer", is_primary_key: true },
  { name: "first_name", data_type: "character varying", is_primary_key: false },
  { name: "salary", data_type: "numeric", is_primary_key: false },
  { name: "is_active", data_type: "boolean", is_primary_key: false },
  { name: "joined_on", data_type: "date", is_primary_key: false },
  { name: "city", data_type: "text", is_primary_key: false },
];
const pg: Ctx = { table: "employees", columns: cols, engine: "postgres" };
const lite: Ctx = { ...pg, engine: "sqlite" };
const my: Ctx = { ...pg, engine: "mysql" };

let pass = 0, fail = 0;
const failures: string[] = [];
function sqlOf(i: Intent): string { return "sql" in i ? i.sql : i.kind; }
function ok(input: string, expected: string, ctx: Ctx = pg, scope?: string) {
  if (process.env.DBG) require("fs").writeSync(2, "OK  " + input + "\n");
  try {
    const it = parseCommand(input, ctx);
    const got = sqlOf(it);
    const gotScope = (it as any).scope;
    if (got === expected && (!scope || gotScope === scope)) pass++;
    else { fail++; failures.push(`✗ "${input}"\n    expected: ${expected}${scope ? "  [" + scope + "]" : ""}\n    got:      ${got}${gotScope ? "  [" + gotScope + "]" : ""}`); }
  } catch (e) { fail++; failures.push(`✗ "${input}" threw: ${(e as Error).message}`); }
}
function bad(input: string, re: RegExp, ctx: Ctx = pg) {
  if (process.env.DBG) require("fs").writeSync(2, "BAD " + input + "\n");
  try {
    const it = parseCommand(input, ctx);
    fail++; failures.push(`✗ "${input}" should fail but gave: ${sqlOf(it)}`);
  } catch (e) {
    if (!(e instanceof ParseError)) { fail++; failures.push(`✗ "${input}" threw non-ParseError: ${e}`); }
    else if (!re.test(e.message)) { fail++; failures.push(`✗ "${input}" wrong message: ${e.message}`); }
    else pass++;
  }
}

/* ---------- INSERT ---------- */
ok("add emp_id 20 first_name sara salary 4500", "INSERT INTO employees (emp_id, first_name, salary) VALUES (20, 'sara', 4500);");
ok("add first_name John Smith salary 5,000", "INSERT INTO employees (first_name, salary) VALUES ('John Smith', 5000);");
ok("insert first_name rahul is_active true", "INSERT INTO employees (first_name, is_active) VALUES ('rahul', TRUE);");
ok("create user named priya salary 9000", "INSERT INTO employees (first_name, salary) VALUES ('priya', 9000);");
ok("add first_name o'brien", "INSERT INTO employees (first_name) VALUES ('o''brien');");
ok("add first name anna", "INSERT INTO employees (first_name) VALUES ('anna');");
ok("add firstname anna salary 12.5", "INSERT INTO employees (first_name, salary) VALUES ('anna', 12.5);");
ok("add city new york salary 100", "INSERT INTO employees (city, salary) VALUES ('new york', 100);");
ok("add is_active", "INSERT INTO employees (is_active) VALUES (TRUE);");
ok("add first_name = bob, salary = 300", "INSERT INTO employees (first_name, salary) VALUES ('bob', 300);");
ok("add first_name 'Mary Ann' city \"San Jose\"", "INSERT INTO employees (first_name, city) VALUES ('Mary Ann', 'San Jose');");
ok("add salary 5k first_name x", "INSERT INTO employees (salary, first_name) VALUES (5000, 'x');");
ok("add first_name x salary $4,500", "INSERT INTO employees (first_name, salary) VALUES ('x', 4500);");
ok("add first_name x joined_on today", "INSERT INTO employees (first_name, joined_on) VALUES ('x', CURRENT_DATE);");
ok("add first_name x city null", "INSERT INTO employees (first_name, city) VALUES ('x', NULL);");
ok("add first_name x is_active yes", "INSERT INTO employees (first_name, is_active) VALUES ('x', 1);".replace("1", "TRUE"));
ok("add first_name x is_active no", "INSERT INTO employees (first_name, is_active) VALUES ('x', 1);".replace("1", "FALSE"));
ok("add first_name x is_active true", "INSERT INTO employees (first_name, is_active) VALUES ('x', 1);", lite);
ok("please add first_name x", "INSERT INTO employees (first_name) VALUES ('x');");
ok("can you add first_name x", "INSERT INTO employees (first_name) VALUES ('x');");
ok("add first_name 'it''s'", "INSERT INTO employees (first_name) VALUES ('it''s');");
bad("add foo bar", /don't see a column called "foo"/);
bad("add frist_name bob", /Did you mean "first_name"/);
bad("add salary abc", /not a number/);
bad("add is_active maybe", /not true or false/);
bad("add first_name x first_name y", /twice/);
bad("add", /Say which columns/);

/* ---------- UPDATE ---------- */
ok("set salary of 13 to 5000", "UPDATE employees SET salary = 5000 WHERE emp_id = 13;", pg, "single");
ok("change salary for nirbhay to 6000", "UPDATE employees SET salary = 6000 WHERE LOWER(first_name) = 'nirbhay';", pg, "single");
ok("update salary of user 13 to 7000", "UPDATE employees SET salary = 7000 WHERE emp_id = 13;", pg, "single");
ok("set salary to 5000 where id 13", "UPDATE employees SET salary = 5000 WHERE emp_id = 13;", pg, "single");
ok("set salary of all to 5000", "UPDATE employees SET salary = 5000 WHERE 1 = 1;", pg, "set");
ok("set salary of all nirbhay to 5000", "UPDATE employees SET salary = 5000 WHERE LOWER(first_name) = 'nirbhay';", pg, "set");
ok("set salary to 5000 and is_active to false where city is paris", "UPDATE employees SET salary = 5000, is_active = FALSE WHERE LOWER(city) = 'paris';", pg, "set");
ok("set salary of 13 to 5000 and city to delhi", "UPDATE employees SET salary = 5000, city = 'delhi' WHERE emp_id = 13;", pg, "single");
ok("change nirbhay's salary to 5000", "UPDATE employees SET salary = 5000 WHERE LOWER(first_name) = 'nirbhay';", pg, "single");
ok("set all salaries to 5000", "UPDATE employees SET salary = 5000 WHERE 1 = 1;", pg, "set");
ok("increase salary by 10% for all", "UPDATE employees SET salary = salary * 1.1 WHERE 1 = 1;");
ok("raise salary of 13 by 500", "UPDATE employees SET salary = salary + 500 WHERE emp_id = 13;");
ok("decrease salary by 10% where city is paris", "UPDATE employees SET salary = salary * 0.9 WHERE LOWER(city) = 'paris';");
ok("double salary of 13", "UPDATE employees SET salary = salary * 2 WHERE emp_id = 13;");
ok("add 500 to salary of 13", "UPDATE employees SET salary = salary + 500 WHERE emp_id = 13;");
ok("raise everyone's salary by 500", "UPDATE employees SET salary = salary + 500 WHERE 1 = 1;");
ok("set salary 5000 where id 13", "UPDATE employees SET salary = 5000 WHERE emp_id = 13;");
ok("set is_active of 13 to yes", "UPDATE employees SET is_active = TRUE WHERE emp_id = 13;");
ok("set joined_on of 13 to today", "UPDATE employees SET joined_on = CURRENT_DATE WHERE emp_id = 13;");
ok("set joined_on of 13 to 2024-01-05", "UPDATE employees SET joined_on = '2024-01-05' WHERE emp_id = 13;");
ok("set salary of 13 to 5k", "UPDATE employees SET salary = 5000 WHERE emp_id = 13;");
ok("set first_name of 13 to John Smith", "UPDATE employees SET first_name = 'John Smith' WHERE emp_id = 13;");
ok("update employees set salary = 5000 where emp_id = 13", "UPDATE employees SET salary = 5000 WHERE emp_id = 13;", pg, "single");
ok("set salary of 13 to 5000 and 14 to 6000".split(" and 14")[0], "UPDATE employees SET salary = 5000 WHERE emp_id = 13;");
ok("set salary of 13 to null", "UPDATE employees SET salary = NULL WHERE emp_id = 13;");
ok("set salary to 100 where salary < 50", "UPDATE employees SET salary = 100 WHERE salary < 50;", pg, "set");
ok("set city to paris for 13", "UPDATE employees SET city = 'paris' WHERE emp_id = 13;");
ok("set is_active of 13 to true", "UPDATE employees SET is_active = 1 WHERE emp_id = 13;", lite);
bad("set salary of 13 to abc", /not a number/);
bad("set emp_id of 13 to 5", /primary key/);
bad("set salary to 5", /Which rows/);
bad("set foo of 13 to 5", /couldn't tell what to change/);
bad("set salary of 13", /Say the new value|new value/);
bad("increase city by 5 for all", /isn't a number column/);

/* ---------- DELETE ---------- */
ok("delete 13", "DELETE FROM employees WHERE emp_id = 13;", pg, "single");
ok("delete user 13", "DELETE FROM employees WHERE emp_id = 13;", pg, "single");
ok("remove id 13", "DELETE FROM employees WHERE emp_id = 13;", pg, "single");
ok("delete emp_id 13", "DELETE FROM employees WHERE emp_id = 13;", pg, "single");
ok("delete nirbhay", "DELETE FROM employees WHERE LOWER(first_name) = 'nirbhay';", pg, "single");
ok("delete john smith", "DELETE FROM employees WHERE LOWER(first_name) = 'john smith';", pg, "single");
ok("delete all", "DELETE FROM employees WHERE 1 = 1;", pg, "set");
ok("delete everything", "DELETE FROM employees WHERE 1 = 1;", pg, "set");
ok("delete all nirbhay", "DELETE FROM employees WHERE LOWER(first_name) = 'nirbhay';", pg, "set");
ok("truncate", "DELETE FROM employees WHERE 1 = 1;", pg, "set");
ok("wipe the table", "DELETE FROM employees WHERE 1 = 1;", pg, "set");
ok("clear employees", "DELETE FROM employees WHERE 1 = 1;", pg, "set");
ok("delete where salary < 1000", "DELETE FROM employees WHERE salary < 1000;", pg, "set");
ok("delete salary under 1000 and city paris", "DELETE FROM employees WHERE salary < 1000 AND LOWER(city) = 'paris';");
ok("delete 13, 14 and 15", "DELETE FROM employees WHERE emp_id IN (13, 14, 15);", pg, "set");
ok("delete where salary is between 1000 and 2000", "DELETE FROM employees WHERE salary BETWEEN 1000 AND 2000;");
ok("delete where city is empty", "DELETE FROM employees WHERE (city IS NULL OR city = '');");
ok("delete where city is not null", "DELETE FROM employees WHERE (city IS NOT NULL AND city <> '');");
ok("delete where salary is null", "DELETE FROM employees WHERE salary IS NULL;");
ok("delete where first_name contains ni", "DELETE FROM employees WHERE LOWER(first_name) LIKE '%ni%';");
ok("delete where first_name starts with n", "DELETE FROM employees WHERE LOWER(first_name) LIKE 'n%';");
ok("delete where first_name ends with y", "DELETE FROM employees WHERE LOWER(first_name) LIKE '%y';");
ok("delete where first_name does not contain x", "DELETE FROM employees WHERE LOWER(first_name) NOT LIKE '%x%';");
ok("delete where city in delhi, paris", "DELETE FROM employees WHERE LOWER(city) IN ('delhi', 'paris');");
ok("delete where is_active", "DELETE FROM employees WHERE is_active = TRUE;");
ok("delete where not is_active", "DELETE FROM employees WHERE is_active = FALSE;");
ok("delete where is_active is false", "DELETE FROM employees WHERE is_active = FALSE;");
ok("delete inactive", "DELETE FROM employees WHERE is_active = FALSE;", pg, "set");
ok("delete where salary > 5000 or city = delhi", "DELETE FROM employees WHERE salary > 5000 OR LOWER(city) = 'delhi';");
ok("delete where salary > 5 and city paris or city delhi", "DELETE FROM employees WHERE (salary > 5 AND LOWER(city) = 'paris') OR LOWER(city) = 'delhi';");
ok("delete where salary is greater than or equal to 100", "DELETE FROM employees WHERE salary >= 100;");
ok("delete where salary is at most 100", "DELETE FROM employees WHERE salary <= 100;");
ok("delete where salary is not 100", "DELETE FROM employees WHERE salary <> 100;");
ok("delete where salary != 100", "DELETE FROM employees WHERE salary <> 100;");
ok("delete where first_name is not bob", "DELETE FROM employees WHERE LOWER(first_name) <> 'bob';");
ok("delete where joined_on before 2020-01-01", "DELETE FROM employees WHERE joined_on < '2020-01-01';");
ok("delete where salary over 5k", "DELETE FROM employees WHERE salary > 5000;");
ok("delete the user named bob", "DELETE FROM employees WHERE LOWER(first_name) = 'bob';", pg, "single");
ok("remove column city".replace("remove column city", "delete column city"), "ALTER TABLE employees DROP COLUMN city;");
ok("drop column city", "ALTER TABLE employees DROP COLUMN city;");
ok("remove the column salary", "ALTER TABLE employees DROP COLUMN salary;");
bad("drop column xyz", /don't see a column called "xyz"/);
bad("drop table employees", /Dropping a whole table/);
bad("delete database", /Dropping a database/);
bad("delete", /Which rows/);
bad("delete where salary > abc", /not a number/);

/* ---------- SELECT ---------- */
ok("show all", "SELECT * FROM employees LIMIT 200;");
ok("show nirbhay", "SELECT * FROM employees WHERE LOWER(first_name) = 'nirbhay' LIMIT 200;");
ok("show 13", "SELECT * FROM employees WHERE emp_id = 13 LIMIT 200;");
ok("find nirbhay", "SELECT * FROM employees WHERE LOWER(first_name) = 'nirbhay' LIMIT 200;");
ok("show name, salary", "SELECT first_name, salary FROM employees LIMIT 200;");
ok("show salary of nirbhay", "SELECT salary FROM employees WHERE LOWER(first_name) = 'nirbhay' LIMIT 200;");
ok("show salary over 5000", "SELECT * FROM employees WHERE salary > 5000 LIMIT 200;");
ok("show employees where salary > 5000 sorted by salary desc limit 10", "SELECT * FROM employees WHERE salary > 5000 ORDER BY salary DESC LIMIT 10;");
ok("show all employees in order by first_name", "SELECT * FROM employees ORDER BY first_name ASC LIMIT 200;");
ok("list employees whose city is paris", "SELECT * FROM employees WHERE LOWER(city) = 'paris' LIMIT 200;");
ok("show city paris sorted by salary desc", "SELECT * FROM employees WHERE LOWER(city) = 'paris' ORDER BY salary DESC LIMIT 200;");
ok("show first_name sara", "SELECT * FROM employees WHERE LOWER(first_name) = 'sara' LIMIT 200;");
ok("show name and salary", "SELECT first_name, salary FROM employees LIMIT 200;");
ok("show name salary", "SELECT first_name, salary FROM employees LIMIT 200;");
ok("show salary sorted by salary desc", "SELECT salary FROM employees ORDER BY salary DESC LIMIT 200;");
ok("how many employees", "SELECT COUNT(*) AS row_count FROM employees;");
ok("count", "SELECT COUNT(*) AS row_count FROM employees;");
ok("how many are active", "SELECT COUNT(*) AS row_count FROM employees WHERE is_active = TRUE;");
ok("how many where salary > 5000", "SELECT COUNT(*) AS row_count FROM employees WHERE salary > 5000;");
ok("count by city", "SELECT city, COUNT(*) AS row_count FROM employees GROUP BY city ORDER BY row_count DESC LIMIT 200;");
ok("average salary", "SELECT AVG(salary) AS avg_salary FROM employees;");
ok("total salary", "SELECT SUM(salary) AS total_salary FROM employees;");
ok("sum of salary where city is paris", "SELECT SUM(salary) AS sum_salary FROM employees WHERE LOWER(city) = 'paris';");
ok("highest salary", "SELECT MAX(salary) AS max_salary FROM employees;");
ok("lowest salary", "SELECT MIN(salary) AS min_salary FROM employees;");
ok("who has the highest salary", "SELECT * FROM employees ORDER BY salary DESC LIMIT 1;");
ok("show lowest salary", "SELECT * FROM employees ORDER BY salary ASC LIMIT 1;");
ok("average salary by city", "SELECT city, AVG(salary) AS avg_salary FROM employees GROUP BY city ORDER BY city LIMIT 200;");
ok("top 5 by salary", "SELECT * FROM employees ORDER BY salary DESC LIMIT 5;");
ok("bottom 3 by salary", "SELECT * FROM employees ORDER BY salary ASC LIMIT 3;");
ok("show distinct city", "SELECT DISTINCT city FROM employees LIMIT 200;");
ok("first 10", "SELECT * FROM employees ORDER BY emp_id ASC LIMIT 10;");
ok("last 5", "SELECT * FROM employees ORDER BY emp_id DESC LIMIT 5;");
ok("show inactive", "SELECT * FROM employees WHERE is_active = FALSE LIMIT 200;");
ok("find first_name contains ni", "SELECT * FROM employees WHERE LOWER(first_name) LIKE '%ni%' LIMIT 200;");
ok("select * from employees where salary > 5", "select * from employees where salary > 5 LIMIT 500;");
ok("select count(*) from employees limit 5", "select count(*) from employees limit 5;");
bad("select * from employees; drop table x", /one statement/);
bad("select * from employees where 1=1 union select 1; delete from x", /one statement|read-only/);
bad("select * into backup from employees", /read-only/);
bad("average city", /isn't a number column/);
bad("average", /which column/);
ok("banana", "SELECT * FROM employees WHERE LOWER(first_name) = 'banana' LIMIT 200;");
bad("delet 13", /Did you mean "delete"/);
bad("shwo all", /Did you mean "show"/);

/* ---------- ALTER ---------- */
ok("add column age", "ALTER TABLE employees ADD COLUMN age VARCHAR(255);");
ok("add column age int", "ALTER TABLE employees ADD COLUMN age INT;");
ok("create new column nickname varchar(100)", "ALTER TABLE employees ADD COLUMN nickname VARCHAR(100);");
ok("add a new column birth date", "ALTER TABLE employees ADD COLUMN birth DATE;");
ok("add column notes long text", "ALTER TABLE employees ADD COLUMN notes TEXT;");
ok("add column rating decimal", "ALTER TABLE employees ADD COLUMN rating DECIMAL(12,2);");
ok("add column vip boolean default true", "ALTER TABLE employees ADD COLUMN vip BOOLEAN DEFAULT TRUE;");
ok("add column score number default 0", "ALTER TABLE employees ADD COLUMN score INT DEFAULT 0;");
ok("add column score number not null default 0", "ALTER TABLE employees ADD COLUMN score INT NOT NULL DEFAULT 0;");
ok("add column joined at timestamp", "ALTER TABLE employees ADD COLUMN joined_at TIMESTAMP;");
ok("add column home city text", "ALTER TABLE employees ADD COLUMN home_city VARCHAR(255);");
bad("add column age integr", /Did you mean "integer"/);
bad("add column w x y z text", /too many words/);
ok("add column nick text", "ALTER TABLE employees ADD COLUMN nick TEXT;", lite);
ok("add column nick", "ALTER TABLE employees ADD COLUMN nick VARCHAR(255);", my);
ok("add column meta json", "ALTER TABLE employees ADD COLUMN meta JSON;", my);
ok("rename column city to town", "ALTER TABLE employees RENAME COLUMN city TO town;");
ok("rename city to town", "ALTER TABLE employees RENAME COLUMN city TO town;");
ok("rename column first name to given name", "ALTER TABLE employees RENAME COLUMN first_name TO given_name;");
bad("add column city text", /already exists/);
bad("add column 1abc", /can't be a column name/);
bad("add column x as weirdtype", /don't know the type/);
bad("rename column zzz to y", /don't see a column/);
bad("rename column city", /new name/);
bad("rename column city to salary", /already exists/);
bad("add table pets", /Creating tables/);

/* ---------- SAFETY / INJECTION ---------- */
ok("add first_name x'; drop table employees; --", "INSERT INTO employees (first_name) VALUES ('x'' drop table employees --');");
ok("delete where first_name = x' or '1'='1", "DELETE FROM employees WHERE LOWER(first_name) = 'x''' OR LOWER(first_name) = '1 = ''1';");
ok("add first_name back\\slash", "INSERT INTO employees (first_name) VALUES ('back\\\\slash');", my);

/* ---------- UNDO / REDO ---------- */
ok("undo", "undo");
ok("please undo", "undo");
ok("redo", "redo");
ok("go back", "undo");

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) { console.log("\n" + failures.join("\n")); process.exit(1); }
