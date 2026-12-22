import { SignOut } from "@/components/SignOut";

export default function NoAccessPage() {
  return (
    <div className="mx-auto mt-10 max-w-sm space-y-3 rounded-md border border-line-soft bg-surface p-6">
      <h1 className="text-xl font-bold">No access</h1>
      <p>Only admins can open the Squads Dashboard.</p>
      <SignOut />
    </div>
  );
}
