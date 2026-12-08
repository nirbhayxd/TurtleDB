<div align="center">

# 🐢 TurtleDB

**The Intelligent, Open-Source Database Manager.**

TurtleDB is a modern desktop application that lets you interact with your databases using natural language. 
Forget complex SQL syntax—just tell the app what to do, and it translates your words into safe, actionable SQL.

[![Tauri](https://img.shields.io/badge/Tauri-2.0-24C8DB?style=for-the-badge&logo=tauri&logoColor=white)](https://tauri.app/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://reactjs.org/)
[![Rust](https://img.shields.io/badge/Rust-1.75+-000000?style=for-the-badge&logo=rust&logoColor=white)](https://www.rust-lang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)](https://opensource.org/licenses/MIT)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg?style=for-the-badge)](http://makeapullrequest.com)

</div>

---

## 📖 What is TurtleDB?

TurtleDB is not just another database GUI. It is a bridge between human language and raw SQL. 

Built with **Rust** for native performance and **React** for a beautiful UI, TurtleDB provides an Excel-like spreadsheet interface to view and edit your data, while packing a powerful AI-like parser in the command bar.

Whether you are a beginner who doesn't know SQL, or a senior developer who wants to save time, TurtleDB makes database management incredibly fast and safe.

---

## ✨ Key Features

- 🧠 **Natural Language Commands**: Type `delete user 13` or `set salary of 13 to 5000` instead of writing complex SQL queries.
- 📊 **Excel-Like Grid**: Powered by AG Grid, supporting virtual scrolling (handle trillions of rows without crashing), inline editing, and server-side pagination.
- 🛡️ **Safety Guards**: If you try to delete a user by name (e.g., `delete john`) and there are multiple "Johns", the app will block the action and force you to use their unique ID to prevent accidental data loss.
- ⏪ **True SQL Undo / Redo**: A custom history engine that reverses your database changes. If you accidentally delete a row, clicking "Undo" generates the exact `INSERT` SQL to bring it back.
- 🌗 **GitHub Themes**: Beautiful, native-feeling Light and Dark modes inspired by GitHub's design system.
- 🔌 **Multi-Database Support**: Connect seamlessly to PostgreSQL, MySQL/MariaDB, and SQLite.
- 🔒 **100% Local**: Your database credentials and data never leave your machine. No telemetry, no cloud.

---

## ⚙️ How it Works (Architecture)

TurtleDB is split into two main parts:

1. **The Rust Backend (`src-tauri`)**: 
   - Uses `sqlx` to handle direct, secure connections to your databases.
   - Performs schema introspection to understand your tables and columns.
   - Handles secure pagination and executes queries natively.
   - Stores connection pools safely in memory.
2. **The React Frontend (`src`)**: 
   - Renders the AG Grid.
   - Contains the **NLP Translator**. The translator breaks down your English sentences into column names, values, and actions, converting them safely into SQL queries before sending them to Rust.

---

## 🚀 Installation (For Regular Users)

You don't need to know how to code to use TurtleDB. 

1. Go to the **[Releases](../../releases)** tab on the right side of this page.
2. Download the installer for your operating system:
   - **Linux**: `.AppImage` (Universal) or `.deb` (Ubuntu/Debian)
   - **Windows**: `.msi` or `.exe`
   - **macOS**: `.dmg`
3. Install, launch, agree to the terms, and connect your database!

> **⚠️ WARNING:** TurtleDB executes raw SQL. **If you delete your database while running a command using this app, we are not responsible for it.** Always create a backup of your database before performing destructive operations.
---

<div align="center">

### ⭐ Support the Project

If Turtle DV helped you, please give it a star! It means a lot.

[![Star History Chart](https://api.star-history.com/svg?repos=nirbhayxd/TurtleDB&type=Date)](https://star-history.com/#nirbhayxd/TurtleDB&Date)

</div>
---

## 💻 Getting Started (For Developers)

Want to contribute, modify the code, or build it from source? Follow these steps:

### Prerequisites
Make sure you have installed:
- [Node.js](https://nodejs.org/) (v18 or higher)
- [Rust](https://www.rust-lang.org/tools/install) (via rustup)
- [Tauri Prerequisites](https://tauri.app/v1/guides/getting-started/prerequisites) for your OS.

### Setup

```bash
# 1. Clone the repository
git clone https://github.com/nirbhayxd/db-studio.git

# 2. Navigate into the project
cd db-studio

# 3. Install frontend dependencies
npm install

# 4. Run the app in development mode
npm run tauri dev
