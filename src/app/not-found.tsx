import Link from "next/link";

export default function NotFound() {
  return (
    <main className="empty-state" style={{ minHeight: "100vh" }}>
      <h1>Screen not found</h1>
      <p>The requested screen does not exist.</p>
      <Link className="button button-primary" href="/">
        Back to overview
      </Link>
    </main>
  );
}
