// TermsContent.tsx
// Terms of Use, Disclaimer & Privacy Policy for TurtleDB.
// EDIT THE CONSTANTS BELOW before you ship.

const APP_NAME = "TurtleDB";
const OWNER = "[YOUR NAME / COMPANY]";
const CONTACT_EMAIL = "[YOUR EMAIL]";
const JURISDICTION = "[YOUR COUNTRY / STATE]"; // e.g. "Maharashtra, India"
const EFFECTIVE_DATE = "[DATE]"; // e.g. "1 January 2027"
const VERSION = "1.0";

type Colors = { text: string; textMuted: string; danger: string; border: string };

type Section = { title: string; body: (string | string[])[] };

const SECTIONS: Section[] = [
  {
    title: "1. Acceptance of These Terms",
    body: [
      `By clicking "I Agree", or by installing, opening, connecting to a database with, or otherwise using ${APP_NAME} (the "Software"), you confirm that you have read, understood and agree to be legally bound by these Terms of Use, Disclaimer and Privacy Policy (together, the "Terms"). If you do not agree, you must click "Reject & Close" and must not use the Software.`,
      `You confirm that you are at least the age of legal majority in your jurisdiction, or that you are using the Software with the permission of a parent, guardian or employer who has authority to accept these Terms on your behalf. If you use the Software on behalf of a company or organisation, you represent that you have authority to bind that organisation, and "you" includes that organisation.`,
    ],
  },
  {
    title: "2. What the Software Is",
    body: [
      `${APP_NAME} is a desktop database client. It lets you connect to databases that you choose, view and edit records in a grid, and run commands, including raw SQL and plain-language commands that the Software tries to translate into SQL. The Software is a tool. It does not decide what is correct, safe or appropriate for your data. Every command that reaches your database is a command that you chose to run.`,
    ],
  },
  {
    title: "3. Data Security & Privacy",
    body: [
      `Local operation. The Software connects directly from your computer to the database you specify. We do not intercept, store or transmit your database credentials or your database contents to any server operated by us. Actions are performed locally on your machine.`,
      `Credentials. Connection details you enter are held in your local system's memory for the duration of your session. You are responsible for keeping your credentials, your device, your operating system account and your network connection secure.`,
      `What we do not collect. We do not knowingly collect, sell, rent or share personal data, database contents, query text or credentials through the Software.`,
      `Third-party systems. When you connect to a database, your data travels between your computer and that database server. The security of that server, of the network between you and it, and of any hosting provider or third-party service involved is outside our control and outside our responsibility.`,
      `Local logs and debug console. The Software may display commands and results in an on-screen debug console. Anything shown there is visible to anyone who can see your screen. Do not share screenshots or recordings that contain credentials or sensitive data.`,
      `Your obligations as data controller. If the databases you work with contain personal data, you alone are responsible for complying with all privacy and data protection laws that apply to you (for example GDPR, CCPA, India's DPDP Act or equivalent laws) and for having a lawful basis to access and process that data.`,
      `Changes. If a future version of the Software changes how data is handled, we will update these Terms and the version number below. Continued use after an update means you accept the updated Terms.`,
    ],
  },
  {
    title: "4. Destructive Actions & Your Responsibility",
    body: [
      `WARNING: Commands such as DELETE, DROP, TRUNCATE, ALTER and UPDATE can permanently change or destroy data. Data that is deleted or overwritten may not be recoverable.`,
      `You are solely responsible for every command executed through the Software, whether you typed it, generated it through the plain-language parser, pasted it from elsewhere, or triggered it by editing a cell, selecting rows or pressing a button. To the fullest extent permitted by law, we are not responsible or liable for any loss, deletion, corruption, alteration or exposure of data, tables, databases or systems resulting from commands executed through the Software.`,
      `Back up first. Always create a complete, tested backup of your database before running any command that modifies data or structure. Never experiment on a production database. Use a copy, a staging environment or a transaction you can roll back.`,
      `Know what you are connected to. Check the host, database name and table shown in the Software before you run a command. You are responsible for confirming that you are connected to the database you intend to change.`,
      `Grid edits are live. Editing a cell, adding a row or removing a row in the grid may immediately write to your database. Undo and redo controls in the Software are provided as a convenience only and are not a substitute for backups. They may not reverse every change.`,
    ],
  },
  {
    title: "5. Natural Language Processing (NLP) Risks",
    body: [
      `The Software includes a parser that converts plain-language instructions (for example "delete 13" or "set salary of 13 to 5000") into SQL. Such translation is inherently imperfect. It may misread your instruction, pick the wrong table, column, row or value, or generate a command that does more than you intended.`,
      `Built-in safety guards, such as blocking certain mass deletions, are best-effort measures. They are not guarantees, may not cover every case, and may fail or be bypassed. They do not remove your responsibility to review each command.`,
      `You must review the generated SQL in the console before executing it and you accept all consequences of running it. The output of the parser is provided without any assurance of accuracy, completeness or suitability.`,
    ],
  },
  {
    title: "6. Authorized Access Only",
    body: [
      `You may only connect to databases and systems that you own or that you have explicit, lawful permission to access and modify. By using the Software you represent and warrant that you are authorized to access every database you connect to and to perform every operation you run.`,
      `You must not use the Software to gain or attempt to gain unauthorized access to any system, to extract, alter or destroy data you have no right to touch, or to circumvent any security measure. Unauthorized access to computer systems may be a criminal offence.`,
    ],
  },
  {
    title: "7. Acceptable Use",
    body: [
      `You agree not to use the Software to:`,
      [
        `violate any law, regulation, court order or third-party right;`,
        `access, copy, modify, delete or disclose data without authorization;`,
        `attack, probe, overload or disrupt any database, server or network (including denial-of-service, SQL injection against systems you do not own, or credential guessing);`,
        `store, process or distribute unlawful, infringing, defamatory or harmful content;`,
        `collect or process personal data in breach of applicable privacy law;`,
        `reverse engineer, decompile or tamper with the Software except where the law expressly allows this despite this restriction, or remove any notices from it;`,
        `resell, sublicense or redistribute the Software, or offer it as a service, unless the licence expressly allows it.`,
      ],
      `We may refuse support to, and you must stop using the Software if you breach this section.`,
    ],
  },
  {
    title: "8. User Responsibility, Indemnity & Hold Harmless",
    body: [
      `You are responsible for your use of the Software, for the data you work with, for any commands you run and for the consequences of those commands.`,
      `To the fullest extent permitted by law, you agree to defend, indemnify and hold harmless ${OWNER}, and its owners, contributors, developers, affiliates and agents, from and against any and all claims, demands, losses, liabilities, damages, penalties, costs and expenses (including reasonable legal fees) arising out of or related to: (a) your use or misuse of the Software; (b) your breach of these Terms; (c) your violation of any law or third-party right, including privacy and data protection rights; (d) any data you access, modify, delete or disclose; and (e) any claim by your employer, client, customer or any other person relating to your use of the Software.`,
    ],
  },
  {
    title: "9. No Warranty",
    body: [
      `THE SOFTWARE IS PROVIDED "AS IS" AND "AS AVAILABLE", WITHOUT WARRANTY OF ANY KIND, EXPRESS, IMPLIED OR STATUTORY, INCLUDING BUT NOT LIMITED TO WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, TITLE, ACCURACY, RELIABILITY, SECURITY AND NON-INFRINGEMENT.`,
      `We do not warrant that the Software will be error-free, bug-free, uninterrupted, secure or free of harmful components; that it will meet your requirements; that it will work with your database version, driver, operating system or configuration; that results, grid contents or generated SQL will be accurate or complete; or that defects will be corrected. The Software may contain bugs that cause incorrect display, incorrect edits or data loss.`,
    ],
  },
  {
    title: "10. Limitation of Liability",
    body: [
      `TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW, IN NO EVENT SHALL ${OWNER.toUpperCase()}, OR ANY AUTHOR, CONTRIBUTOR, COPYRIGHT HOLDER OR AFFILIATE, BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, EXEMPLARY OR PUNITIVE DAMAGES, OR FOR ANY LOSS OF DATA, LOSS OF PROFITS, LOSS OF REVENUE, LOSS OF BUSINESS, LOSS OF GOODWILL, BUSINESS INTERRUPTION, COST OF SUBSTITUTE SERVICES OR RECOVERY, OR SECURITY BREACH, ARISING OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THESE TERMS, WHETHER IN CONTRACT, TORT (INCLUDING NEGLIGENCE), STRICT LIABILITY OR OTHERWISE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGES.`,
      `If, despite the above, liability is found to exist, our total aggregate liability for all claims relating to the Software will not exceed the amount you paid for the Software in the twelve months before the claim arose, or zero if you paid nothing.`,
      `Some jurisdictions do not allow certain exclusions or limitations, including those for death, personal injury, fraud or consumer rights that cannot be waived. In those jurisdictions our liability is limited to the maximum extent the law permits. Nothing in these Terms excludes liability that cannot be excluded by law.`,
    ],
  },
  {
    title: "11. Third-Party Software & Services",
    body: [
      `The Software relies on third-party components, libraries and database drivers (for example AG Grid, Tauri and database client libraries). These are provided under their own licences and we are not responsible for their behaviour, defects, vulnerabilities or availability.`,
      `Databases and database providers you connect to (including PostgreSQL, MySQL, SQLite and any hosted service) are not affiliated with, endorsed by or controlled by us. Their names are used only to describe compatibility. Your use of them is governed by their own terms.`,
    ],
  },
  {
    title: "12. Data Backups, Recovery & Disaster Planning",
    body: [
      `We do not provide backup, recovery, restore or rollback services for your data. You are responsible for maintaining your own backups, point-in-time recovery, access controls, read-only accounts where appropriate, and disaster-recovery plans. We strongly recommend connecting with the least-privileged database account that does the job, and using a read-only account when you only need to view data.`,
    ],
  },
  {
    title: "13. Not Professional Advice",
    body: [
      `Nothing in the Software, its guide, its messages or its generated output is legal, financial, security, compliance or other professional advice. Seek qualified advice before running commands against data that matters, particularly production, financial, medical or regulated data.`,
    ],
  },
  {
    title: "14. Security Vulnerabilities & Responsible Disclosure",
    body: [
      `No software is free of vulnerabilities. If you believe you have found a security issue in the Software, please report it to ${CONTACT_EMAIL} and give us a reasonable time to investigate before public disclosure. We make no commitment to fix any issue within any timeframe.`,
    ],
  },
  {
    title: "15. Intellectual Property",
    body: [
      `The Software, its design, name, logo and source code are owned by ${OWNER} or its licensors and are protected by intellectual property laws, subject to any open-source licences that apply to specific components. Except for the limited, revocable, non-exclusive, non-transferable right to use the Software for its intended purpose in accordance with these Terms, no rights are granted to you.`,
      `You keep all rights in your own databases and data. We claim no ownership of any data you access through the Software.`,
    ],
  },
  {
    title: "16. Feedback",
    body: [
      `If you send us suggestions or feedback, you agree we may use them without restriction or compensation to you.`,
    ],
  },
  {
    title: "17. Updates, Changes & Discontinuation",
    body: [
      `We may update, change, suspend or discontinue the Software or any feature at any time, with or without notice, and we have no obligation to provide updates, maintenance or support. We may revise these Terms from time to time. The current version and effective date appear at the end of this document, and you may be asked to accept updated Terms to keep using the Software.`,
    ],
  },
  {
    title: "18. Termination",
    body: [
      `These Terms apply until terminated. You may stop using the Software at any time by closing and uninstalling it. We may terminate or restrict your right to use the Software at any time if you breach these Terms. Sections that by their nature should survive termination (including 4 to 6, 8 to 10, 19 and 20) will survive.`,
    ],
  },
  {
    title: "19. Force Majeure",
    body: [
      `We are not liable for any failure or delay caused by events beyond our reasonable control, including natural disasters, power or internet failures, hardware or operating-system faults, third-party service outages, malware, cyber-attacks, labour disputes, government action or war.`,
    ],
  },
  {
    title: "20. Governing Law & Dispute Resolution",
    body: [
      `These Terms are governed by the laws of ${JURISDICTION}, without regard to conflict-of-law rules. Subject to any mandatory consumer protections that apply to you, the courts of ${JURISDICTION} have exclusive jurisdiction over any dispute arising from these Terms or the Software.`,
      `Before starting any formal proceeding, you agree to first contact us at ${CONTACT_EMAIL} and try in good faith to resolve the dispute informally for at least 30 days.`,
    ],
  },
  {
    title: "21. General",
    body: [
      `Entire agreement: these Terms are the entire agreement between you and us about the Software and replace any earlier understanding. Severability: if any provision is held unenforceable, the rest remains in effect and the provision will be enforced to the maximum extent permitted. No waiver: our failure to enforce a right is not a waiver of it. Assignment: you may not assign these Terms without our written consent; we may assign them freely. Headings are for convenience only. These Terms may be provided in electronic form and your clicking "I Agree" is a valid electronic signature and acceptance.`,
    ],
  },
  {
    title: "22. Contact",
    body: [
      `Questions about these Terms or privacy: ${CONTACT_EMAIL}.`,
    ],
  },
];

export default function TermsContent({ c }: { c: Colors }) {
  return (
    <div>
      <p style={{ marginTop: 0 }}>
        <strong style={{ color: c.danger }}>
          IMPORTANT, PLEASE READ CAREFULLY: THIS SOFTWARE CAN PERMANENTLY MODIFY OR DELETE YOUR DATABASE. YOU USE IT ENTIRELY AT YOUR OWN RISK. ALWAYS KEEP A BACKUP.
        </strong>
      </p>

      {SECTIONS.map((s) => (
        <div key={s.title} style={{ marginBottom: "18px" }}>
          <p style={{ margin: "0 0 6px", color: c.text, fontWeight: 700 }}>{s.title}</p>
          {s.body.map((b, i) =>
            Array.isArray(b) ? (
              <ul key={i} style={{ margin: "0 0 8px", paddingLeft: "20px" }}>
                {b.map((li, j) => (
                  <li key={j} style={{ marginBottom: "4px" }}>{li}</li>
                ))}
              </ul>
            ) : (
              <p key={i} style={{ margin: "0 0 8px" }}>{b}</p>
            )
          )}
        </div>
      ))}

      <div style={{ borderTop: `1px solid ${c.border}`, paddingTop: "12px", fontSize: "12px" }}>
        {APP_NAME} Terms of Use, Disclaimer & Privacy Policy. Version {VERSION}. Effective {EFFECTIVE_DATE}.
        <br />
        By clicking "I Agree" you confirm that you have read and accepted all of the above.
      </div>
    </div>
  );
}
