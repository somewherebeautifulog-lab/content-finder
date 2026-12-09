export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="wrap" style={{ paddingTop: 80, maxWidth: 380 }}>
      <div className="card">
        <h1 className="title" style={{ fontSize: 22 }}>Content Finder</h1>
        <form method="post" action="/api/login">
          <label htmlFor="pw">Password</label>
          <input id="pw" name="password" type="password" autoComplete="current-password" required autoFocus />
          {error && <p className="err">Wrong password.</p>}
          <div className="btns">
            <button className="primary" type="submit">Log in</button>
          </div>
        </form>
      </div>
    </main>
  );
}
