import { useStore } from '../data/store';
import { AccountPicker } from '../components/AccountPicker';
import { PageHeader } from '../components/ui';

export default function Settings() {
  const { mode, signOut, allAccounts, accounts } = useStore();
  const hidden = allAccounts.filter(a => !a.enabled).length;
  return (
    <>
      <PageHeader eyebrow="Choose what you see" title="Settings" />
      {hidden > 0 && <div className="banner" role="note">{hidden} detected account{hidden === 1 ? ' is' : 's are'} not added yet. Tick {hidden === 1 ? 'it' : 'them'} below to see {hidden === 1 ? 'it' : 'them'} in Orbit.</div>}
      <AccountPicker />
      <section className="g p22 col" style={{ gap: 12 }}>
        <div className="disp h2">Your journal</div>
        <div className="kv"><span>Mode</span><span>{mode === 'cloud' ? 'Cloud (Supabase)' : 'Demo (sample data, saved in this browser only)'}</span></div>
        <div className="kv"><span>Accounts shown in Orbit</span><span className="num">{accounts.length} of {allAccounts.length}</span></div>
        <div className="kv" style={{ borderBottom: 0 }}><span>Time zone</span><span>India (Asia/Kolkata)</span></div>
        {mode === 'cloud' && <div><button type="button" className="btn" onClick={() => void signOut()}>Sign out</button></div>}
      </section>
    </>
  );
}
