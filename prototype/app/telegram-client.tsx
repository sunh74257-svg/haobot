"use client";

export default function TelegramClientPrototype({
  onReturnAdmin,
}: {
  businessState: any;
  setBusinessState: (value: any) => void;
  clientState: any;
  setClientState: (value: any) => void;
  nowIso: string;
  onReturnAdmin: () => void;
}) {
  return (
    <main className="telegram-prototype">
      <section className="telegram-placeholder">
        <strong>七天号码助手</strong>
        <span>@qtdb_number_bot</span>
        <button onClick={onReturnAdmin}>返回后台</button>
      </section>
    </main>
  );
}
