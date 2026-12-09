# Team Daily

A web page for our team's daily routine, task schedule and work log.
The site is hosted free on **GitHub Pages**. Logins and data are stored in a free **Supabase** database.

- **Today**: your routine checklist, your open tasks, the team's work log for the day, and a table showing who has finished their routine and written their log.
- **Tasks**: To do / In progress / Done board. Anyone can add a task for anyone, with a due date and priority.
- **Work log**: each person writes what they did each day. You can browse past days and filter by person.
- **Routine**: the team lead sets daily checklist items for everyone or for one person.
- **Team** (admin): approve new sign-ups, make admins, remove access.

Pages update by themselves when a teammate changes something.

## Setup (one time, about 15 minutes)

### 1. Create the database (Supabase)
1. Go to https://supabase.com, sign up (free), and click **New project**. Pick any name and a database password, and choose the region closest to you.
2. When the project is ready, open **SQL Editor** → **New query**. Paste the whole contents of `supabase-schema.sql` and click **Run**. It should say "Success".
3. Open **Authentication** → **Sign In / Providers** → **Email** and turn **off** "Confirm email". Then click **Save**. This lets teammates sign up without waiting for a confirmation email.
4. Open **Project Settings** → **API** (also called **Data API** / **API Keys**) and copy:
   - the **Project URL** (looks like `https://abcd1234.supabase.co`)
   - the **anon public** key (or the **publishable** key)
5. Paste both into `config.js`.
   Never use the `service_role` / secret key. That one must stay private.

### 2. Put the site on GitHub
1. On https://github.com, click **New repository**. Name it `team-daily`, choose **Public**, and click **Create repository**.
2. Click **uploading an existing file** and drag in these files:
   `index.html`, `app.js`, `config.js`, `style.css`, `supabase-schema.sql`, `README.md`.
   Click **Commit changes**.
3. Go to **Settings** → **Pages**. Under **Branch**, choose `main` and `/ (root)`, then click **Save**.
4. Wait about 1 minute. The page shows your address: `https://YOUR-USERNAME.github.io/team-daily/`

### 3. Connect the two
In Supabase, open **Authentication** → **URL Configuration**. Set **Site URL** to your GitHub Pages address from step 2.4. This makes "Forgot password" emails link back to the site.

### 4. Start using it
1. Open your site, click **Sign up**, and create your account. **The first account becomes the team lead (admin).**
2. Go to **Routine** and add the daily items.
3. Send the link to teammates and ask them to **Sign up**.
4. When they appear under **Team** → **Waiting for approval**, click **Approve**.

## Changing the site later
Edit a file on GitHub (click it, then the pencil icon, then **Commit changes**), or upload a new version. GitHub Pages updates in about a minute.

## Is the data safe?
- The key in `config.js` is a public key that Supabase is designed to put in web pages. The database rules in `supabase-schema.sql` only let **approved** team members read anything. People can only tick their own routine and delete their own logs. Only admins can manage the routine and the team.
- Tasks can be changed by the person they're assigned to, the person who created them, or an admin.
- Supabase's free plan pauses a project after about a week with no visits. Normal daily use keeps it awake. If it pauses, click **Restore** in the Supabase dashboard.
- To back up, use Supabase **Table Editor** → pick a table → **Export to CSV**.
