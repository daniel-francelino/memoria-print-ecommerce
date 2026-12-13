export function NoticeList({ notices }: { notices: readonly string[] }) {
  return (
    <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
      {notices.map((notice) => (
        <li key={notice}>{notice}</li>
      ))}
    </ul>
  );
}
