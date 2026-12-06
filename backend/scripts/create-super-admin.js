import "dotenv/config";
import pg from "pg";

const email = process.argv[2] || process.env.SUPER_ADMIN_EMAIL;

if (!email) {
  console.error("Usage: node scripts/create-super-admin.js you@example.com");
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : undefined,
});

async function main() {
  await client.connect();
  const { rows } = await client.query(
    `SELECT u.id, u.email, u."emailVerified", p.full_name, p.role
       FROM "user" u LEFT JOIN profiles p ON p.user_id = u.id
      WHERE lower(u.email) = lower($1)`,
    [email]
  );
  const user = rows[0];
  if (!user) {
    console.error(`No registered user found with email ${email}. Register first.`);
    process.exitCode = 1;
    return;
  }
  if (!user.emailVerified) {
    console.error("That user's email is not verified yet. Verify it before promoting.");
    process.exitCode = 1;
    return;
  }
  await client.query(
    `INSERT INTO profiles (user_id, full_name, role)
     VALUES ($1, $2, 'super_admin')
     ON CONFLICT (user_id) DO UPDATE SET role = 'super_admin', updated_at = now()`,
    [user.id, user.full_name || "Owner"]
  );
  console.log(`Promoted ${email} to super_admin.`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await client.end().catch(() => {});
  });
