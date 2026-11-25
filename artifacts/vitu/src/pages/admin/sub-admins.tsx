import { useEffect, useMemo, useState } from "react";
import { AdminLayout } from "@/components/admin-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { adminJson } from "@/lib/vj-fetch";
import { PasswordRequirements } from "@/components/password-requirements";
import { isValidAccountPassword, PASSWORD_POLICY_MESSAGE } from "@/lib/password-policy";
import { VjPerformanceAnalytics } from "./vj-performance-analytics";
import { Plus, Edit, Trash2, Eye, KeyRound } from "lucide-react";

interface SubAdmin {
  id: number;
  username: string;
  displayName: string;
  email: string | null;
  phone: string | null;
  role: string;
  isActive: boolean;
  advancedUploadEnabled: boolean;
  mobileMoneyNumber: string | null;
  createdAt: string;
  earnings: {
    movieCount: number;
    totalViews: number;
    watchHours: number;
    grossUgx: number;
    paidUgx: number;
    pendingUgx: number;
    availableUgx: number;
    withdrawalUnlocked: boolean;
  };
}

export default function AdminSubAdmins() {
  const [rows, setRows] = useState<SubAdmin[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<SubAdmin | null>(null);
  const [toggleBusyId, setToggleBusyId] = useState<number | null>(null);
  const { toast } = useToast();
  const vjRows = useMemo(() => rows.filter((row) => row.role === "vj"), [rows]);

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await adminJson<SubAdmin[]>("/api/sub-admins");
      setRows(data);
      if (!silent) setLoadError(null);
    } catch (err: any) {
      if (!silent) {
        setLoadError(err instanceof Error ? err.message : "Could not load VJ and sub-admin accounts.");
        toast({ title: "Failed to load", description: err.message, variant: "destructive" });
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    const interval = window.setInterval(() => { void load(true); }, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const remove = async (id: number) => {
    if (!confirm("Delete this account? Their uploaded movies stay but earnings tracking is lost.")) return;
    try {
      await adminJson(`/api/sub-admins/${id}`, { method: "DELETE" });
      toast({ title: "Deleted" });
      load();
    } catch (err: any) {
      toast({ title: "Delete failed", description: err.message, variant: "destructive" });
    }
  };

  const toggleAdvancedUpload = async (vj: SubAdmin) => {
    setToggleBusyId(vj.id);
    try {
      await adminJson(`/api/sub-admins/${vj.id}`, {
        method: "PUT",
        body: JSON.stringify({ advancedUploadEnabled: !vj.advancedUploadEnabled }),
      });
      toast({ title: !vj.advancedUploadEnabled ? "Advanced upload enabled" : "Advanced upload disabled" });
      await load(true);
    } catch (err: any) {
      toast({ title: "Could not update upload access", description: err.message, variant: "destructive" });
    } finally {
      setToggleBusyId(null);
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Sub-Admins &amp; VJs</h1>
            <p className="text-sm text-muted-foreground mt-1">VJ rewards accrue at UGX 120 per qualified hour from paid titles watched by active subscribers. Withdrawals unlock at 1,000 pooled qualified hours.</p>
          </div>
          <Dialog open={createOpen} onOpenChange={setCreateOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2"><Plus size={16} /> Add VJ / Sub-Admin</Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader><DialogTitle>Create Account</DialogTitle></DialogHeader>
              <SubAdminForm
                onSaved={() => { setCreateOpen(false); load(); }}
              />
            </DialogContent>
          </Dialog>
        </div>

        {loadError && (
          <div role="alert" data-testid="status-sub-admins-error" className="flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p className="text-destructive">Accounts could not be loaded: {loadError}</p>
            <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading} data-testid="button-retry-sub-admins">Try again</Button>
          </div>
        )}

        <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
          <DialogContent className="max-w-lg">
            <DialogHeader><DialogTitle>Edit {editing?.displayName}</DialogTitle></DialogHeader>
            {editing && (
              <SubAdminForm
                initial={editing}
                onSaved={() => { setEditing(null); load(); }}
              />
            )}
          </DialogContent>
        </Dialog>

        <div className="border border-border/50 rounded-xl bg-card overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>Account</TableHead>
                <TableHead>Role</TableHead>
                <TableHead className="text-right">Movies</TableHead>
                <TableHead className="text-right">Views</TableHead>
                <TableHead className="text-right">Qualified hours</TableHead>
                <TableHead className="text-right">Rewards earned (UGX)</TableHead>
                <TableHead className="text-right">Unpaid balance (UGX)</TableHead>
                <TableHead>Withdrawal access</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={9} className="text-center py-8 text-muted-foreground">Loading...</TableCell></TableRow>
              ) : loadError && rows.length === 0 ? (
                <TableRow><TableCell colSpan={9} className="text-center py-8 text-destructive">Account data is unavailable. Try loading again.</TableCell></TableRow>
              ) : rows.length === 0 ? (
                <TableRow><TableCell colSpan={9} className="text-center py-8 text-muted-foreground">No accounts yet</TableCell></TableRow>
              ) : rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <div>
                      <div className="font-medium flex items-center gap-2">
                        {r.displayName}
                        {!r.isActive && <Badge variant="outline" className="text-destructive border-destructive/40">disabled</Badge>}
                      </div>
                      <div className="text-xs text-muted-foreground">@{r.username}{r.phone ? ` • ${r.phone}` : ""}</div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={r.role === "sub_admin" ? "text-amber-400 border-amber-400/30" : "text-purple-400 border-purple-400/30"}>
                      {r.role === "sub_admin" ? "Sub-Admin" : "VJ"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{r.earnings.movieCount}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    <span className="inline-flex items-center gap-1"><Eye size={12} />{r.earnings.totalViews.toLocaleString()}</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{r.earnings.watchHours.toLocaleString(undefined, { maximumFractionDigits: 2 })}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.earnings.grossUgx.toLocaleString()}</TableCell>
                  <TableCell className="text-right tabular-nums text-primary font-medium">{r.earnings.availableUgx.toLocaleString()}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className={r.earnings.withdrawalUnlocked ? "text-primary border-primary/40" : "text-amber-400 border-amber-400/30"}>
                      {r.earnings.withdrawalUnlocked ? "Unlocked" : "Locked"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      {r.role === "vj" && <Button size="sm" variant={r.advancedUploadEnabled ? "default" : "outline"} disabled={toggleBusyId === r.id} aria-label={`Toggle advanced uploads for ${r.displayName}`} onClick={() => void toggleAdvancedUpload(r)}>{toggleBusyId === r.id ? "Saving…" : `IDs ${r.advancedUploadEnabled ? "On" : "Off"}`}</Button>}
                      <Button variant="ghost" size="icon" onClick={() => setEditing(r)}><Edit size={16} /></Button>
                      <Button variant="ghost" size="icon" className="text-destructive" onClick={() => remove(r.id)}><Trash2 size={16} /></Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <VjPerformanceAnalytics vjs={vjRows} accountsLoading={loading} />

        <div className="text-sm text-muted-foreground p-4 rounded-lg bg-muted/30 border border-border/30">
          <p className="flex items-center gap-2"><KeyRound size={14} className="text-primary" /> VJs use the regular Vitu sign-in with the email or username and password set here. Successful sign-in opens the VJ dashboard.</p>
        </div>
      </div>
    </AdminLayout>
  );
}

function SubAdminForm({ initial, onSaved }: { initial?: SubAdmin; onSaved: () => void }) {
  const [username, setUsername] = useState(initial?.username ?? "");
  const [displayName, setDisplayName] = useState(initial?.displayName ?? "");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [email, setEmail] = useState(initial?.email ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [mobileMoneyNumber, setMm] = useState(initial?.mobileMoneyNumber ?? "");
  const [role, setRole] = useState(initial?.role ?? "vj");
  const [isActive, setActive] = useState(initial?.isActive ?? true);
  const [advancedUploadEnabled, setAdvancedUploadEnabled] = useState(initial?.advancedUploadEnabled ?? false);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    const shouldSetPassword = !initial || password.length > 0;
    if (shouldSetPassword && !isValidAccountPassword(password)) {
      setPasswordError(PASSWORD_POLICY_MESSAGE);
      return;
    }
    if (shouldSetPassword && password !== confirmPassword) {
      setPasswordError("The passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const body: any = { displayName, email, phone, mobileMoneyNumber, role, isActive, advancedUploadEnabled: role === "vj" && advancedUploadEnabled };
      if (!initial) {
        body.username = username || email; // default username to email if blank
        body.password = password;
        await adminJson("/api/sub-admins", { method: "POST", body: JSON.stringify(body) });
        toast({ title: "Account created", description: `${displayName} can use the regular Vitu sign-in with ${email}. Their account opens the VJ dashboard.` });
      } else {
        if (password) body.password = password;
        await adminJson(`/api/sub-admins/${initial.id}`, { method: "PUT", body: JSON.stringify(body) });
        toast({ title: "Saved" });
      }
      onSaved();
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label>Email <span className="text-destructive">*</span></Label>
          <Input type="email" value={email ?? ""} onChange={(e) => setEmail(e.target.value)} required disabled={!!initial} placeholder="vj@example.com" />
          <p className="text-[11px] text-muted-foreground">Used as the VJ's login. Save these credentials and share them.</p>
        </div>
        <div className="space-y-1">
          <Label>Display Name</Label>
          <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required placeholder="VJ Junior" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label>Username (optional)</Label>
          <Input value={username} onChange={(e) => setUsername(e.target.value)} disabled={!!initial} placeholder="defaults to email" />
        </div>
        <div className="space-y-1">
          <Label>Phone</Label>
          <Input value={phone ?? ""} onChange={(e) => setPhone(e.target.value)} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label>Mobile Money Number</Label>
          <Input value={mobileMoneyNumber ?? ""} onChange={(e) => setMm(e.target.value)} placeholder="e.g. 0772..." />
        </div>
        <div className="space-y-1">
          <Label>Role</Label>
          <select value={role} onChange={(e) => setRole(e.target.value)} className="w-full bg-background border border-border rounded-md h-9 px-3 text-sm">
            <option value="vj">VJ</option>
            <option value="sub_admin">Sub-Admin</option>
          </select>
        </div>
      </div>
      {role === "vj" && (
        <label className="flex items-start gap-2 rounded-md border border-border/60 p-3 text-sm">
          <input type="checkbox" checked={advancedUploadEnabled} onChange={(e) => setAdvancedUploadEnabled(e.target.checked)} />
          <span><span className="font-medium">Enable ID-assisted uploads and movie links</span><span className="mt-1 block text-xs text-muted-foreground">Allows this VJ to use TMDB/IMDb IDs and direct video-file links in the upload window.</span></span>
        </label>
      )}
      <div className="space-y-1">
        <Label htmlFor="sub-admin-password">{initial ? "New Password (leave blank to keep)" : "Password"}</Label>
        <Input
          id="sub-admin-password"
          type="password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setPasswordError(null);
            if (!e.target.value) setConfirmPassword("");
          }}
          autoComplete="new-password"
          required={!initial}
          aria-describedby="sub-admin-password-requirements"
        />
        {(!initial || password.length > 0) && (
          <>
            <div id="sub-admin-password-requirements">
              <PasswordRequirements password={password} />
            </div>
            <div className="space-y-1 pt-2">
              <Label htmlFor="sub-admin-confirm-password">Confirm Password</Label>
              <Input
                id="sub-admin-confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setPasswordError(null);
                }}
                autoComplete="new-password"
                required
              />
              {confirmPassword && password !== confirmPassword && (
                <p className="text-xs text-destructive">The passwords do not match.</p>
              )}
            </div>
          </>
        )}
        {passwordError && <p role="alert" className="text-xs text-destructive">{passwordError}</p>}
      </div>
      {initial && (
        <div className="flex items-center gap-2">
          <input id="active" type="checkbox" checked={isActive} onChange={(e) => setActive(e.target.checked)} />
          <Label htmlFor="active">Account active</Label>
        </div>
      )}
      <div className="flex justify-end pt-2">
        <Button type="submit" disabled={busy}>{busy ? "Saving..." : initial ? "Save Changes" : "Create"}</Button>
      </div>
    </form>
  );
}
