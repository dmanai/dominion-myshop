import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  FileText,
  Landmark,
  Lock,
  MessageCircle,
  Save,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import {
  OwnerProfileData,
  changeShopPassword,
  getOwnerProfile,
  requestShopDeletion,
  saveOwnerProfileSection,
} from '../lib/shopService';
import { PLAN_LABELS, PlanTier } from '../types';
import { ADMIN_WHATSAPP } from '../config/shopConfig';
import { buildWhatsAppUrl } from '../utils/whatsapp';
import { processImageUpload } from '../utils/imageRule';
import { SafeImage } from './SafeImage';

interface AdminProfileTabProps {
  shopId: string | null;
  shopSlug: string;
  shopName: string;
  shopPhoto?: string;
  shopWhatsapp: string;
  shopVillage?: string;
  shopLocation?: string;
  plan?: PlanTier;
  renewalDate?: string | null;
  deletionRequestedAt?: string | null;
  deletionRequestReason?: string | null;
  onDeletionRequested?: (requestedAt: string, reason: string) => void;
  passwordHash: string | null;
  sessionMinutes: number;
  onSessionMinutesChange: (mins: number) => void;
  onPasswordChanged: () => void;
  onLogoutAll: () => void;
}

const EMPTY_PROFILE: OwnerProfileData = {
  owner_name: '',
  owner_phone: '',
  owner_address: '',
  bank_account: '',
  bank_ifsc: '',
  bank_name: '',
  upi_id: '',
  gst_number: '',
  trade_licence: '',
  fssai_number: '',
  session_minutes: 30,
};

function maskAccount(acct: string): string {
  const clean = acct.replace(/\s+/g, '');
  if (!clean) return '';
  if (clean.length <= 4) return clean;
  return `****${clean.slice(-4)}`;
}

export function AdminProfileTab({
  shopId,
  shopSlug,
  shopName,
  shopPhoto = '',
  shopWhatsapp,
  shopVillage = '',
  shopLocation = '',
  plan = 'Free',
  renewalDate = null,
  deletionRequestedAt = null,
  deletionRequestReason = null,
  onDeletionRequested,
  passwordHash,
  sessionMinutes,
  onSessionMinutesChange,
  onPasswordChanged,
  onLogoutAll,
}: AdminProfileTabProps) {
  const [profile, setProfile] = useState<OwnerProfileData>(EMPTY_PROFILE);
  const [editableShopName, setEditableShopName] = useState(shopName);
  const [currentPhoto, setCurrentPhoto] = useState(shopPhoto);
  const [loading, setLoading] = useState(false);

  const [msg, setMsg] = useState<Record<string, string>>({});
  const [err, setErr] = useState<Record<string, string>>({});

  // Bank edit state (masked by default after save)
  const [editingBankAcct, setEditingBankAcct] = useState(false);
  const [bankAcctInput, setBankAcctInput] = useState('');

  // Password change state
  const [currPass, setCurrPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [forgotPhone, setForgotPhone] = useState('');

  // Close / Delete Shop request state
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePass, setDeletePass] = useState('');
  const [deleteReason, setDeleteReason] = useState(deletionRequestReason || '');
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [localRequestedAt, setLocalRequestedAt] = useState<string | null>(deletionRequestedAt);

  const loadProfile = useCallback(async () => {
    if (!shopId) return;
    setLoading(true);
    const res = await getOwnerProfile(shopId);
    setLoading(false);
    if (res.ok) {
      const waLast10 = (shopWhatsapp || '').replace(/\D/g, '').slice(-10);
      const fallbackAddress = (shopVillage || shopLocation || '').trim();
      const hydrated: OwnerProfileData = {
        ...res.profile,
        owner_phone: res.profile.owner_phone.trim() || waLast10,
        owner_address: res.profile.owner_address.trim() || fallbackAddress,
      };
      setProfile(hydrated);
      setBankAcctInput(res.profile.bank_account);
      if (res.profile.session_minutes && res.profile.session_minutes !== sessionMinutes) {
        onSessionMinutesChange(res.profile.session_minutes);
      }
    }
  }, [shopId, shopWhatsapp, shopVillage, shopLocation, onSessionMinutesChange, sessionMinutes]);

  useEffect(() => {
    void loadProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shopId]);

  const setNotice = (section: string, text: string) => {
    setErr((prev) => ({ ...prev, [section]: '' }));
    setMsg((prev) => ({ ...prev, [section]: text }));
    window.setTimeout(() => setMsg((prev) => ({ ...prev, [section]: '' })), 2500);
  };

  const setError = (section: string, text: string) => {
    setMsg((prev) => ({ ...prev, [section]: '' }));
    setErr((prev) => ({ ...prev, [section]: text }));
  };

  const handleSaveOwner = async () => {
    if (!shopId) return;
    const digits = profile.owner_phone.replace(/\D/g, '');
    if (profile.owner_phone.trim() && digits.length !== 10) {
      setError('owner', 'Enter a valid 10-digit Owner Phone.');
      return;
    }
    const { error } = await saveOwnerProfileSection(shopId, {
      name: editableShopName.trim() || null,
      owner_name: profile.owner_name.trim() || null,
      owner_phone: digits || null,
      owner_address: profile.owner_address.trim() || null,
    });
    if (error) setError('owner', error);
    else setNotice('owner', 'Saved ✅');
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopId) return;
    if (newPass.length < 4 || newPass.length > 8) {
      setError('pass', 'New Password / PIN must be 4-8 characters.');
      return;
    }
    if (newPass !== confirmPass) {
      setError('pass', 'New password and Confirm do not match.');
      return;
    }
    const { error } = await changeShopPassword(
      shopId,
      currPass,
      newPass,
      passwordHash,
      shopSlug
    );
    if (error) {
      setError('pass', error);
      return;
    }
    setCurrPass('');
    setNewPass('');
    setConfirmPass('');
    setNotice('pass', 'Password changed ✅');
    window.setTimeout(() => {
      onPasswordChanged();
    }, 1000);
  };

  const handleSessionPick = async (mins: number) => {
    onSessionMinutesChange(mins);
    setProfile((prev) => ({ ...prev, session_minutes: mins }));
    if (shopId) {
      await saveOwnerProfileSection(shopId, { session_minutes: mins });
    }
    setNotice('session', `You will stay logged in for ${mins} min.`);
  };

  const handleSaveBank = async () => {
    if (!shopId) return;
    const ifsc = profile.bank_ifsc.trim().toUpperCase();
    if (ifsc && ifsc.length !== 11) {
      setError('bank', 'IFSC must be 11 characters.');
      return;
    }
    const acctToSave = editingBankAcct ? bankAcctInput.trim() : profile.bank_account.trim();
    const { error } = await saveOwnerProfileSection(shopId, {
      bank_name: profile.bank_name.trim() || null,
      bank_account: acctToSave || null,
      bank_ifsc: ifsc || null,
      upi_id: profile.upi_id.trim() || null,
    });
    if (error) {
      setError('bank', error);
      return;
    }
    setProfile((prev) => ({ ...prev, bank_account: acctToSave, bank_ifsc: ifsc }));
    setEditingBankAcct(false);
    setNotice('bank', 'Saved ✅');
  };

  const handleSaveDocs = async () => {
    if (!shopId) return;
    const gst = profile.gst_number.trim().toUpperCase();
    if (gst && gst.length !== 15) {
      setError('docs', 'GST Number must be 15 characters.');
      return;
    }
    const { error } = await saveOwnerProfileSection(shopId, {
      gst_number: gst || null,
      trade_licence: profile.trade_licence.trim() || null,
      fssai_number: profile.fssai_number.trim() || null,
    });
    if (error) setError('docs', error);
    else {
      setProfile((prev) => ({ ...prev, gst_number: gst }));
      setNotice('docs', 'Saved ✅');
    }
  };

  const forgotWaUrl = buildWhatsAppUrl(
    ADMIN_WHATSAPP,
    `Hi Admin, I forgot my MyShop admin password for ${shopName || shopSlug} (slug: ${shopSlug}). Phone: ${
      forgotPhone || profile.owner_phone || shopWhatsapp.replace(/\D/g, '').slice(-10)
    }. Please help reset it.`
  );

  return (
    <div className="space-y-4">
      {loading && (
        <p className="rounded-2xl bg-white p-3 text-center text-xs font-semibold text-[#57534E] border border-[#E6DFD3]">
          Loading profile...
        </p>
      )}

      {/* Plan Tier & Renewal Date */}
      <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-2.5">
        <h2 className="text-base font-extrabold text-[#1F2937]">Plan &amp; Renewal</h2>
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl bg-[#ECFDF5] p-3 border border-[#BBF7D0]">
            <p className="text-[11px] font-semibold text-[#57534E]">Current Plan</p>
            <p className="text-sm font-extrabold text-[#15803D]">{PLAN_LABELS[plan] || plan}</p>
          </div>
          <div className="rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DFD3]">
            <p className="text-[11px] font-semibold text-[#57534E]">Renewal Date</p>
            <p className="text-sm font-extrabold text-[#1F2937]">
              {renewalDate
                ? new Date(renewalDate).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })
                : 'No renewal due'}
            </p>
          </div>
        </div>
      </section>

      {/* A) Shop Owner Details */}
      <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-3">
        <div className="flex items-center gap-2">
          <User className="h-5 w-5 text-[#15803D]" />
          <h2 className="text-base font-extrabold text-[#1F2937]">Shop Owner Details</h2>
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#57534E] mb-1">Owner Name</label>
          <input
            type="text"
            value={profile.owner_name}
            onChange={(e) => setProfile((p) => ({ ...p, owner_name: e.target.value }))}
            placeholder="Full name"
            className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#57534E] mb-1">
            Owner Phone (10-digit)
          </label>
          <input
            type="tel"
            inputMode="numeric"
            maxLength={10}
            value={profile.owner_phone}
            onChange={(e) =>
              setProfile((p) => ({
                ...p,
                owner_phone: e.target.value.replace(/\D/g, '').slice(0, 10),
              }))
            }
            placeholder="9862XXXXXX"
            className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#57534E] mb-1">Owner Address</label>
          <textarea
            rows={2}
            value={profile.owner_address}
            onChange={(e) => setProfile((p) => ({ ...p, owner_address: e.target.value }))}
            placeholder="House/street, town, state"
            className="w-full rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 py-2.5 text-base text-[#1F2937]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#57534E] mb-1">Shop Name</label>
          <input
            type="text"
            value={editableShopName}
            onChange={(e) => setEditableShopName(e.target.value)}
            className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
          />
          <p className="mt-1 text-[11px] font-semibold text-[#57534E]">Slug (read-only): {shopSlug}</p>
        </div>

        <div className="space-y-2 rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DFD3]">
          <span className="block text-xs font-bold text-[#57534E]">Change Shop Photo</span>
          <div className="flex items-center gap-3">
            <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full bg-[#ECFDF5] border border-[#BBF7D0]">
              <SafeImage src={currentPhoto} alt={editableShopName || 'Shop'} kind="shop" />
            </div>
            <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#EFE9DF] px-3.5 text-xs font-bold text-[#1C1917] border border-[#DDD5C7]">
              <Upload className="h-4 w-4 shrink-0" />
              <span>Change Shop Photo</span>
              <input
                type="file"
                accept="image/jpeg,image/png"
                className="sr-only"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file || !shopId) return;
                  const res = await processImageUpload(file);
                  if (!res.ok || !res.dataUrl) {
                    setError('owner', res.error || 'Could not process photo.');
                    return;
                  }
                  const { error } = await saveOwnerProfileSection(shopId, {
                    shop_photo: res.dataUrl,
                  });
                  if (error) setError('owner', error);
                  else {
                    setCurrentPhoto(res.dataUrl);
                    setNotice('owner', 'Shop photo updated ✅');
                  }
                }}
              />
            </label>
          </div>
          <p className="text-[11px] text-[#57534E]">Auto-compressed to &lt;= 180KB (JPG/PNG).</p>
        </div>

        {err.owner && <p className="text-xs font-bold text-[#991B1B]">{err.owner}</p>}
        {msg.owner && <p className="text-xs font-bold text-[#15803D]">{msg.owner}</p>}

        <button
          type="button"
          onClick={() => void handleSaveOwner()}
          className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 text-sm font-bold text-white"
        >
          <Save className="h-4 w-4" />
          <span>Save Owner Details</span>
        </button>
      </section>

      {/* B) Password / PIN */}
      <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-[#15803D]" />
            <h2 className="text-base font-extrabold text-[#1F2937]">Password / PIN</h2>
          </div>
          <button
            type="button"
            onClick={() => setShowPass((s) => !s)}
            aria-label={showPass ? 'Hide passwords' : 'Show passwords'}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl bg-[#EFE9DF] text-[#1C1917] border border-[#DDD5C7]"
          >
            {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>

        <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-2.5">
          <input
            type={showPass ? 'text' : 'password'}
            value={currPass}
            onChange={(e) => setCurrPass(e.target.value)}
            placeholder="Current Password"
            className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
          />
          <input
            type={showPass ? 'text' : 'password'}
            value={newPass}
            onChange={(e) => setNewPass(e.target.value)}
            placeholder="New Password / PIN (4-8 chars)"
            className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
          />
          <input
            type={showPass ? 'text' : 'password'}
            value={confirmPass}
            onChange={(e) => setConfirmPass(e.target.value)}
            placeholder="Confirm New Password"
            className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
          />

          {err.pass && <p className="text-xs font-bold text-[#991B1B]">{err.pass}</p>}
          {msg.pass && <p className="text-xs font-bold text-[#15803D]">{msg.pass}</p>}

          <button
            type="submit"
            className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 text-sm font-bold text-white"
          >
            <Check className="h-4 w-4" />
            <span>Change Password</span>
          </button>
        </form>

        <div className="pt-1 border-t border-[#EFE9DF] space-y-2">
          <button
            type="button"
            onClick={() => setShowForgot((s) => !s)}
            className="text-xs font-bold text-[#15803D] underline underline-offset-2"
          >
            Forgot Password?
          </button>

          {showForgot && (
            <div className="rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DFD3] space-y-2">
              <p className="text-xs font-medium text-[#57534E]">
                Enter Shop WhatsApp Number to request a manual reset from Hornbill Support on WhatsApp.
              </p>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={forgotPhone}
                onChange={(e) => setForgotPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="Shop WhatsApp (10 digits)"
                className="w-full min-h-[44px] rounded-xl border border-[#DDD5C7] bg-white px-3 text-base text-[#1F2937]"
              />
              <a
                href={forgotWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-[#EFE9DF] px-3 text-xs font-bold text-[#1C1917] border border-[#DDD5C7]"
              >
                <MessageCircle className="h-4 w-4 text-[#15803D]" />
                <span>Forgot Password? Message Admin on WhatsApp</span>
              </a>
            </div>
          )}
        </div>
      </section>

      {/* C) Login Session Timing */}
      <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-3">
        <h2 className="text-base font-extrabold text-[#1F2937]">Login Session Timing</h2>
        <div className="grid grid-cols-4 gap-1.5">
          {[5, 15, 30, 60].map((mins) => {
            const active = sessionMinutes === mins;
            return (
              <button
                key={mins}
                type="button"
                onClick={() => void handleSessionPick(mins)}
                className={`min-h-[48px] rounded-xl text-xs font-bold border transition ${
                  active
                    ? 'bg-[#15803D] text-white border-[#15803D]'
                    : 'bg-[#EFE9DF] text-[#1C1917] border-[#DDD5C7]'
                }`}
              >
                {mins} min
              </button>
            );
          })}
        </div>
        <p className="text-xs font-semibold text-[#57534E]">
          You will stay logged in for {sessionMinutes} min.
        </p>
        {msg.session && <p className="text-xs font-bold text-[#15803D]">{msg.session}</p>}
      </section>

      {/* D) Bank + Payment */}
      <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-3">
        <div className="flex items-center gap-2">
          <Landmark className="h-5 w-5 text-[#15803D]" />
          <h2 className="text-base font-extrabold text-[#1F2937]">Bank + Payment</h2>
        </div>
        <p className="rounded-xl bg-[#ECFDF5] px-3 py-2 text-xs font-bold text-[#15803D] border border-[#BBF7D0]">
          Only you see this. Never shown to customers.
        </p>

        <div>
          <label className="block text-xs font-semibold text-[#57534E] mb-1">Bank Name</label>
          <input
            type="text"
            value={profile.bank_name}
            onChange={(e) => setProfile((p) => ({ ...p, bank_name: e.target.value }))}
            placeholder="e.g. State Bank of India"
            className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-semibold text-[#57534E]">Account Number</label>
            <button
              type="button"
              onClick={() => {
                setEditingBankAcct((v) => !v);
                setBankAcctInput(profile.bank_account);
              }}
              className="text-xs font-bold text-[#15803D]"
            >
              {editingBankAcct ? 'Cancel' : 'Edit'}
            </button>
          </div>
          {editingBankAcct ? (
            <input
              type="text"
              inputMode="numeric"
              value={bankAcctInput}
              onChange={(e) => setBankAcctInput(e.target.value)}
              placeholder="Enter account number"
              className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
            />
          ) : (
            <input
              type="text"
              readOnly
              value={maskAccount(profile.bank_account)}
              placeholder="Not added"
              className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#EFE9DF] px-3.5 text-base font-bold text-[#1C1917]"
            />
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#57534E] mb-1">IFSC (11 chars)</label>
          <input
            type="text"
            maxLength={11}
            value={profile.bank_ifsc}
            onChange={(e) =>
              setProfile((p) => ({ ...p, bank_ifsc: e.target.value.toUpperCase() }))
            }
            placeholder="e.g. SBIN0001234"
            className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#57534E] mb-1">UPI ID</label>
          <input
            type="text"
            value={profile.upi_id}
            onChange={(e) => setProfile((p) => ({ ...p, upi_id: e.target.value }))}
            placeholder="name@upi"
            className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
          />
        </div>

        {err.bank && <p className="text-xs font-bold text-[#991B1B]">{err.bank}</p>}
        {msg.bank && <p className="text-xs font-bold text-[#15803D]">{msg.bank}</p>}

        <button
          type="button"
          onClick={() => void handleSaveBank()}
          className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 text-sm font-bold text-white"
        >
          <Save className="h-4 w-4" />
          <span>Save Bank & Payment</span>
        </button>
      </section>

      {/* E) Business Documents */}
      <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-3">
        <div className="flex items-center gap-2">
          <FileText className="h-5 w-5 text-[#15803D]" />
          <h2 className="text-base font-extrabold text-[#1F2937]">Business Documents</h2>
        </div>
        <p className="text-xs text-[#57534E]">
          Optional - Add when you have it. Needed for GST invoice later.
        </p>

        <div>
          <label className="block text-xs font-semibold text-[#57534E] mb-1">
            GST Number (optional, 15 chars)
          </label>
          <input
            type="text"
            maxLength={15}
            value={profile.gst_number}
            onChange={(e) =>
              setProfile((p) => ({ ...p, gst_number: e.target.value.toUpperCase() }))
            }
            placeholder="15-character GSTIN"
            className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#57534E] mb-1">
            Trade Licence Number (optional)
          </label>
          <input
            type="text"
            value={profile.trade_licence}
            onChange={(e) => setProfile((p) => ({ ...p, trade_licence: e.target.value }))}
            placeholder="Licence number"
            className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#57534E] mb-1">
            FSSAI Number (optional, for food shops)
          </label>
          <input
            type="text"
            value={profile.fssai_number}
            onChange={(e) => setProfile((p) => ({ ...p, fssai_number: e.target.value }))}
            placeholder="14-digit FSSAI"
            className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
          />
        </div>

        {err.docs && <p className="text-xs font-bold text-[#991B1B]">{err.docs}</p>}
        {msg.docs && <p className="text-xs font-bold text-[#15803D]">{msg.docs}</p>}

        <button
          type="button"
          onClick={() => void handleSaveDocs()}
          className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 text-sm font-bold text-white"
        >
          <Save className="h-4 w-4" />
          <span>Save Documents</span>
        </button>
      </section>

      {/* F) Danger */}
      <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#FECACA] space-y-2.5">
        <h2 className="text-base font-extrabold text-[#991B1B]">Session Security</h2>
        <button
          type="button"
          onClick={onLogoutAll}
          className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#EFE9DF] px-4 text-sm font-bold text-[#991B1B] border border-[#FECACA]"
        >
          <span>🔒 Logout All Devices</span>
        </button>
      </section>

      {/* G) Collapsible Close or Delete Shop */}
      <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#FECACA] space-y-3">
        <button
          type="button"
          aria-expanded={deleteOpen}
          onClick={() => setDeleteOpen((o) => !o)}
          className="flex w-full min-h-[48px] items-center justify-between gap-2 text-left"
        >
          <span className="inline-flex items-center gap-2 text-sm font-extrabold text-[#991B1B]">
            <Trash2 className="h-4 w-4 shrink-0" />
            <span>Close or Delete Shop</span>
          </span>
          {deleteOpen ? (
            <ChevronUp className="h-4 w-4 text-[#991B1B]" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[#991B1B]" />
          )}
        </button>

        {localRequestedAt ? (
          <div
            role="status"
            className="rounded-2xl bg-[#FEF3C7] p-3.5 border border-[#FDE68A] space-y-1"
          >
            <p className="text-sm font-extrabold text-[#92400E]">
              Deletion request sent to Dominion HQ Admin
            </p>
            <p className="text-xs text-[#B45309]">
              Requested on{' '}
              {new Date(localRequestedAt).toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })}
              . Your shop will not be permanently deleted until HQ reviews the request.
            </p>
          </div>
        ) : (
          deleteOpen && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!shopId) return;
                setDeleteError('');
                if (!deletePass.trim()) {
                  setDeleteError('Please enter your admin password to confirm.');
                  return;
                }
                setDeleteSubmitting(true);
                const res = await requestShopDeletion(shopId, deletePass, deleteReason);
                setDeleteSubmitting(false);
                if (!res.ok) {
                  setDeleteError(res.error);
                  return;
                }
                setLocalRequestedAt(res.requestedAt);
                setDeletePass('');
                onDeletionRequested?.(res.requestedAt, deleteReason.trim());
              }}
              className="space-y-2.5 pt-1 border-t border-[#FECACA]"
            >
              <p className="text-xs text-[#57534E] leading-relaxed">
                This submits a deletion request to Dominion HQ Admin. Your shop is{' '}
                <strong>not</strong> permanently deleted immediately.
              </p>

              <div>
                <label className="block text-xs font-semibold text-[#57534E] mb-1">
                  Admin Password (required)
                </label>
                <input
                  type="password"
                  required
                  value={deletePass}
                  onChange={(e) => setDeletePass(e.target.value)}
                  placeholder="Enter your admin password"
                  className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 text-base text-[#1F2937]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#57534E] mb-1">
                  Reason (optional)
                </label>
                <textarea
                  rows={2}
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  placeholder="Why are you closing this shop?"
                  className="w-full rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3.5 py-2 text-base text-[#1F2937]"
                />
              </div>

              {deleteError && (
                <p role="alert" className="text-xs font-bold text-[#991B1B]">
                  {deleteError}
                </p>
              )}

              <button
                type="submit"
                disabled={deleteSubmitting}
                className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#991B1B] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#7F1D1D] disabled:opacity-60"
              >
                <Trash2 className="h-4 w-4 shrink-0" />
                <span>{deleteSubmitting ? 'Submitting...' : 'Request Shop Deletion'}</span>
              </button>
            </form>
          )
        )}
      </section>
    </div>
  );
}
