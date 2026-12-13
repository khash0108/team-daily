# Team Daily

A web page for our team's daily routine, task schedule and work log.
The site is hosted free on **GitHub Pages**, and the data is stored in a free **Supabase** database.
There's no login: anyone with the link picks their name and starts working. The site remembers the choice in their browser.

- **Today**: your routine checklist, your open tasks, the team's work log for the day, and a table showing who has finished their routine and written their log.
- **Tasks**: To do / In progress / Done board. Anyone can add a task for anyone, with a due date and priority.
- **Work log**: each person writes what they did each day. You can browse past days and filter by person.
- **Routine**: daily checklist items for everyone or for one person.
- **Team**: add, rename or remove team members.

- **Task follow-up** (`followup.html`): the team's Excel follow-up sheet (Ажлын лист) as a shared table: №, task, owners, start date, planned end date, status and progress notes. Everyone writes their progress in the Тайлбар column, and each note keeps its date and author. Overdue tasks show the due date in red. You can filter by person or status, and **Excel (CSV) татах** downloads the table.

Pages update by themselves when a teammate changes something.

### Adding Task follow-up to an existing setup

In Supabase **SQL Editor** → **New query**, paste the whole of `followup-schema.sql` and click **Run**. It only adds two new tables (`followup_tasks`, `followup_notes`) and fills in the tasks from the Excel sheet. It doesn't change or delete any existing data. Don't re-run `supabase-schema.sql`: that one resets all tables.

## Setup

1. **Database:** in Supabase, open **SQL Editor** → **New query**, paste the whole of `supabase-schema.sql`, and click **Run**.
2. **Connect:** put the Supabase **Project URL** and **publishable key** in `config.js`.
3. **Publish:** upload the files to a GitHub repository, then go to **Settings** → **Pages** → **Branch: main** → **Save**.

## Using it

Open the link, then type your name and click **Join the team**, or pick your name if it's already there.
On a new computer or browser you pick your name again. Use **Not you?** in the top bar to switch person.

## Good to know

- Anyone who has the link can see and change the data, so don't put confidential information in it.
- Supabase's free plan pauses a project after about a week with no visits. Normal daily use keeps it awake. If it pauses, click **Restore** in the Supabase dashboard.
- To back up, use Supabase **Table Editor** → pick a table → **Export to CSV**.
