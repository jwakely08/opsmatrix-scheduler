// "＋ ADD A TEAMMATE" — the Admin makes a login without leaving OpsMatrix (teammate.ts has the
// why; supabase/functions/create-teammate does the making). Opened from the status pill's menu.
//
// One card, top to bottom: who has a login now → their name → their email → what they may do →
// the password to hand over (suggested, changeable) → Create login. Afterwards the card shows the
// email and password once, big enough to read across a table, with a Copy button.
//
// The invite code — the older way, for someone who already has a login — stays, folded away at
// the bottom, and opens by itself if the server function was never switched on for this site.
import React, { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseUrl, supabaseAnonKey } from "./cloudConfig";
import {
  createTeammate, makePassword, teammateRoleName,
  type TeammateField, type TeammateRole
} from "./teammate";

interface Person { display_name: string; role: string }

const CAN: Record<TeammateRole, string> = {
  supervisor: "Rooms and schedules. No Scope, no Admin Settings, no importing, no deleting.",
  staff: "Can look. Can't change anything."
};

export function AddTeammate({ sb, onClose }: { sb: SupabaseClient; onClose: () => void }) {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<TeammateRole>("supervisor");
  const [password, setPassword] = useState(() => makePassword());
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ message: string; field?: TeammateField } | null>(null);
  const [made, setMade] = useState<{ name: string; email: string; password: string; role: TeammateRole } | null>(null);
  const [copied, setCopied] = useState(false);
  // the older way
  const [showInvite, setShowInvite] = useState(false);
  const [inviteRole, setInviteRole] = useState<TeammateRole>("supervisor");
  const [inviteCode, setInviteCode] = useState("");
  const [inviteMsg, setInviteMsg] = useState("");

  const loadPeople = () => {
    void sb.from("profiles").select("display_name, role").order("created_at").then((r) => {
      if (!r.error) setPeople((r.data ?? []) as Person[]);
    });
  };
  useEffect(loadPeople, []); // eslint-disable-line react-hooks/exhaustive-deps

  const create = async () => {
    setBusy(true); setProblem(null);
    try {
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token ?? "";
      if (!token) {
        setProblem({ message: navigator.onLine === false
          ? "You're offline. Adding a teammate needs the internet — try again when you're connected."
          : "Your sign-in needs renewing. Sign out, sign in again, then add the teammate." });
        return;
      }
      const r = await createTeammate({ name, email, password, role }, {
        url: supabaseUrl ?? "", anonKey: supabaseAnonKey ?? "", token, online: navigator.onLine
      });
      if (r.ok) {
        setMade({ name: r.name, email: r.email, password, role: r.role });
        setCopied(false);
        loadPeople();
      } else {
        setProblem({ message: r.message, field: r.field });
        if (r.reason === "not-set-up") setShowInvite(true);
      }
    } finally { setBusy(false); }
  };

  const another = () => {
    setMade(null); setName(""); setEmail(""); setRole("supervisor"); setPassword(makePassword()); setProblem(null);
  };

  const makeInvite = async () => {
    setInviteMsg(""); setInviteCode("");
    const r = await sb.rpc("create_invite", { invite_role: inviteRole });
    if (r.error) setInviteMsg(r.error.message);
    else setInviteCode(String(r.data));
  };

  const copy = (text: string) => {
    void navigator.clipboard?.writeText(text).then(() => setCopied(true), () => setCopied(false));
  };

  return (
    <div className="pro-modalback" onClick={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="pro-modal teammate">
        <div className="pshead">
          <h2>{made ? "✓ Login created" : "＋ Add a teammate"}</h2>
          {!busy && <button className="pbtn ghost" onClick={onClose}>✕</button>}
        </div>

        {made ? (
          <>
            <p className="pnote"><b>{made.name}</b> can sign in now, as <b>{teammateRoleName(made.role)}</b>.
              Give them these two lines:</p>
            <div className="teammate-creds">
              <div><small>Email</small><code>{made.email}</code></div>
              <div><small>Password</small><code>{made.password}</code></div>
            </div>
            <button className="pbtn wide" onClick={() => copy("OpsMatrix sign-in\nEmail: " + made.email + "\nPassword: " + made.password)}>
              {copied ? "✓ Copied" : "⧉ Copy both"}
            </button>
            <p className="pnote">On their iPad they open OpsMatrix and sign in with these. That's all — no code.
              <br /><b>This password is shown only now.</b> Write it down or copy it before closing.</p>
            <div className="prow">
              <button className="pbtn" onClick={another}>＋ Add another</button>
              <button className="pbtn primary" onClick={onClose}>Done</button>
            </div>
          </>
        ) : (
          <>
            {people && people.length > 0 && (
              <div className="teammate-people">
                <small>Who has a login now</small>
                {people.map((p, i) => (
                  <div key={i}><span>{p.display_name || "(no name)"}</span><b>{teammateRoleName(p.role)}</b></div>
                ))}
              </div>
            )}
            <label className={"pfield" + (problem?.field === "name" ? " bad" : "")}>Their name
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Maria Lopez"
                autoComplete="off" />
            </label>
            <label className={"pfield" + (problem?.field === "email" ? " bad" : "")}>Their email <small>this is what they sign in with</small>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com"
                autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
            </label>
            <div className="pfield">What they can do
              <div className="teammate-roles">
                {(["supervisor", "staff"] as TeammateRole[]).map((r) => (
                  <button key={r} type="button" className={"teammate-role" + (role === r ? " on" : "")} onClick={() => setRole(r)}>
                    <b>{role === r ? "● " : "○ "}{teammateRoleName(r)}</b>
                    <span>{CAN[r]}</span>
                  </button>
                ))}
              </div>
            </div>
            <label className={"pfield" + (problem?.field === "password" ? " bad" : "")}>Their password <small>made for you — change it if you like</small>
              <div className="prow">
                <input value={password} onChange={(e) => setPassword(e.target.value)}
                  autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
                <button type="button" className="pbtn small" onClick={() => setPassword(makePassword())}>↻ New one</button>
              </div>
            </label>
            {problem && <p className="warntext">⚠ {problem.message}</p>}
            <button className="pbtn primary wide" disabled={busy || !name.trim() || !email.trim() || !password}
              onClick={() => void create()}>
              {busy ? "Creating the login…" : "Create login"}
            </button>

            <div className="teammate-other">
              <button className="plink" onClick={() => setShowInvite(!showInvite)}>
                {showInvite ? "▾" : "▸"} They already have an OpsMatrix login? Use an invite code
              </button>
              {showInvite && (
                <div className="invitebox">
                  <div className="prow">
                    <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as TeammateRole)}>
                      <option value="supervisor">Scheduler</option>
                      <option value="staff">View only</option>
                    </select>
                    <button className="pbtn small primary" onClick={() => void makeInvite()}>Create code</button>
                  </div>
                  {inviteCode && (
                    <p className="pnote keysaved">
                      Code: <code>{inviteCode}</code>{" "}
                      <button className="plink" onClick={() => void navigator.clipboard?.writeText(inviteCode)}>copy</button>
                      <br />They sign in, tap <b>“Have an invite code instead?”</b> and type it. It works once and
                      expires in 7 days.
                    </p>
                  )}
                  {inviteMsg && <p className="warntext">⚠ {inviteMsg}</p>}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
