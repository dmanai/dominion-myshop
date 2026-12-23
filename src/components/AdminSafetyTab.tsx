import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  HardDrive,
  MessageCircle,
  Plus,
  RefreshCw,
  ShieldAlert,
  Ticket,
} from 'lucide-react';
import {
  addShopWarning,
  approveInviteRequest,
  createInviteCode,
  estimateShopStorageBytes,
  getInviteCodes,
  getInviteRequests,
  getShopReports,
  getShopWarnings,
  toggleInviteCodeActive,
} from '../lib/shopService';
import {
  InviteCodeRecord,
  InviteRequestRecord,
  ShopConfig,
  ShopReportRecord,
  ShopWarningRecord,
} from '../types';
import { buildWhatsAppUrl } from '../utils/whatsapp';

interface AdminSafetyTabProps {
  shopId: string | null;
  shopSlug: string;
  config: ShopConfig;
}

const SHOP_STORAGE_SOFT_LIMIT_BYTES = 2 * 1024 * 1024; // ~2MB budget per shop -> 500 shops ≈ 1GB Free tier

export function AdminSafetyTab({ shopId, shopSlug, config }: AdminSafetyTabProps) {
  const [codes, setCodes] = useState<InviteCodeRecord[]>([]);
  const [requests, setRequests] = useState<InviteRequestRecord[]>([]);
  const [warnings, setWarnings] = useState<ShopWarningRecord[]>([]);
  const [reports, setReports] = useState<ShopReportRecord[]>([]);
  const [loading, setLoading] = useState(false);

  const [newCode, setNewCode] = useState('');
  const [newVillage, setNewVillage] = useState(config.village || config.town || 'Chumoukedima');
  const [newMaxUses, setNewMaxUses] = useState(5);
  const [warnReason, setWarnReason] = useState('');
  const [notice, setNotice] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [c, r, w, rep] = await Promise.all([
      getInviteCodes(),
      getInviteRequests(),
      shopId ? getShopWarnings(shopId) : Promise.resolve([]),
      shopId ? getShopReports(shopId) : Promise.resolve([]),
    ]);
    setCodes(c);
    setRequests(r);
    setWarnings(w);
    setReports(rep);
    setLoading(false);
  }, [shopId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const storageBytes = estimateShopStorageBytes(config);
  const storageKb = Math.round(storageBytes / 1024);
  const storagePct = Math.min(100, Math.round((storageBytes / SHOP_STORAGE_SOFT_LIMIT_BYTES) * 100));

  const handleCreateBatch = async () => {
    if (!newCode.trim()) return;
    const { error } = await createInviteCode({
      code: newCode,
      village: newVillage || 'Nagaland',
      maxUses: newMaxUses,
      invitedBy: shopSlug,
    });
    if (error) {
      setNotice(error);
      return;
    }
    setNewCode('');
    setNotice('Invite code created ✅');
    void loadAll();
  };

  const handleCommunityInvite = async () => {
    if (!config.is_verified) {
      setNotice('Community invites unlock once your shop is verified.');
      return;
    }
    const mine = codes.filter((c) => c.invited_by === shopSlug);
    if (mine.length >= 2) {
      setNotice('You already used your 2 community invites.');
      return;
    }
    const prefix = (config.village || 'SHOP').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    const code = `${prefix}-${Math.floor(10 + Math.random() * 90)}`;
    const { error } = await createInviteCode({
      code,
      village: config.village || config.town || 'Nagaland',
      maxUses: 1,
      invitedBy: shopSlug,
    });
    if (error) setNotice(error);
    else {
      setNotice(`Community invite created: ${code}`);
      void loadAll();
    }
  };

  const handleApproveRequest = async (req: InviteRequestRecord) => {
    const res = await approveInviteRequest(req);
    if (res.error) {
      setNotice(res.error);
      return;
    }
    if (res.code) {
      const msg = `Hello ${req.name}! Your MyShop invite is approved. Use code ${res.code} at ${window.location.origin}/join to create your shop.`;
      window.open(buildWhatsAppUrl(`91${req.phone}`, msg), '_blank', 'noopener,noreferrer');
      setNotice(`Approved ${req.name} — code ${res.code}`);
    }
    void loadAll();
  };

  const handleAddWarning = async (severity: 'Warning' | 'Ban') => {
    if (!shopId || !warnReason.trim()) return;
    const { error } = await addShopWarning({
      shopId,
      reason: warnReason,
      severity,
      warnedBy: 'Admin',
    });
    if (error) setNotice(error);
    else {
      setWarnReason('');
      setNotice(`${severity} logged.`);
      void loadAll();
    }
  };

  return (
    <div className="space-y-4">
      {/* Storage Meter */}
      <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HardDrive className="h-5 w-5 text-[#15803D]" />
            <h2 className="text-base font-extrabold text-[#1F2937]">Storage Used</h2>
          </div>
          <span className="text-xs font-bold text-[#57534E]">
            {storageKb} KB / 2048 KB ({storagePct}%)
          </span>
        </div>
        <div className="h-3 w-full overflow-hidden rounded-full bg-[#EFE9DF]">
          <div
            style={{ width: `${storagePct}%` }}
            className={`h-full rounded-full transition-all ${
              storagePct >= 70 ? 'bg-[#C2410C]' : 'bg-[#15803D]'
            }`}
          />
        </div>
        {storagePct >= 70 && (
          <p className="rounded-xl bg-[#FFF7ED] px-3 py-2 text-xs font-bold text-[#C2410C] border border-[#FDBA74]">
            ⚠️ Over 70% of free-tier shop image budget used. Keep photos under 180KB.
          </p>
        )}
      </section>

      {notice && (
        <p className="rounded-2xl bg-[#ECFDF5] px-3.5 py-2.5 text-xs font-bold text-[#15803D] border border-[#BBF7D0]">
          {notice}
        </p>
      )}

      {/* Invite Codes & Community Invite */}
      <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Ticket className="h-5 w-5 text-[#15803D]" />
            <h2 className="text-base font-extrabold text-[#1F2937]">Invite Codes</h2>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-[#EFE9DF] px-2.5 text-xs font-bold text-[#1C1917] border border-[#DDD5C7]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <input
            type="text"
            value={newCode}
            onChange={(e) => setNewCode(e.target.value.toUpperCase())}
            placeholder="TRIBAL-01"
            className="min-h-[44px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-2.5 text-sm font-bold text-[#1F2937]"
          />
          <input
            type="text"
            value={newVillage}
            onChange={(e) => setNewVillage(e.target.value)}
            placeholder="Chumoukedima"
            className="min-h-[44px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-2.5 text-sm text-[#1F2937]"
          />
          <input
            type="number"
            min={1}
            value={newMaxUses}
            onChange={(e) => setNewMaxUses(Math.max(1, parseInt(e.target.value, 10) || 1))}
            className="min-h-[44px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-2.5 text-sm text-[#1F2937]"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleCreateBatch()}
            className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-[#15803D] px-3 text-xs font-bold text-white"
          >
            <Plus className="h-4 w-4" />
            <span>Create Batch</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCommunityInvite()}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#EFE9DF] px-3 text-xs font-bold text-[#1C1917] border border-[#DDD5C7]"
          >
            Community Invite (max 2)
          </button>
        </div>

        {codes.length > 0 && (
          <div className="space-y-1.5">
            {codes.map((c) => (
              <div
                key={c.code}
                className="flex items-center justify-between gap-2 rounded-xl bg-[#FAF7F2] px-3 py-2 border border-[#E6DFD3] text-xs"
              >
                <div>
                  <p className="font-extrabold text-[#1F2937]">
                    {c.code} <span className="font-normal text-[#57534E]">({c.village})</span>
                  </p>
                  <p className="text-[#57534E]">
                    Used {c.used_count}/{c.max_uses}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void toggleInviteCodeActive(c.code, !c.is_active).then(loadAll)}
                  className={`min-h-[36px] rounded-lg px-2.5 font-bold border ${
                    c.is_active
                      ? 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]'
                      : 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]'
                  }`}
                >
                  {c.is_active ? 'Active' : 'Paused'}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Pending Invite Requests */}
      <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-2.5">
        <h2 className="text-base font-extrabold text-[#1F2937]">
          Invite Requests ({requests.length})
        </h2>
        {requests.length === 0 ? (
          <p className="text-xs text-[#57534E]">No invite requests yet.</p>
        ) : (
          requests.map((r) => (
            <div
              key={r.id}
              className="rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DFD3] space-y-2 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-extrabold text-[#1F2937]">{r.name}</p>
                  <p className="text-[#57534E]">
                    {r.village} · {r.phone}
                  </p>
                  <p className="text-[#1F2937]">Sells: {r.what_they_sell}</p>
                </div>
                <span className="rounded-full bg-[#EFE9DF] px-2 py-0.5 text-[10px] font-bold">
                  {r.status}
                </span>
              </div>
              {r.status === 'Pending' && (
                <button
                  type="button"
                  onClick={() => void handleApproveRequest(r)}
                  className="inline-flex w-full min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#15803D] px-3 text-xs font-bold text-white"
                >
                  <Check className="h-4 w-4" />
                  <MessageCircle className="h-4 w-4" />
                  <span>Approve &amp; Send Code on WhatsApp</span>
                </button>
              )}
              {r.generated_code && (
                <p className="font-bold text-[#15803D]">Code: {r.generated_code}</p>
              )}
            </div>
          ))
        )}
      </section>

      {/* Customer Reports & Warnings / Ban Log */}
      <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-3">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-[#991B1B]" />
          <h2 className="text-base font-extrabold text-[#1F2937]">
            Warnings / Ban Log ({warnings.length})
          </h2>
        </div>

        <div className="space-y-2">
          <input
            type="text"
            value={warnReason}
            onChange={(e) => setWarnReason(e.target.value)}
            placeholder="Reason (e.g. late reply, banned item)"
            className="w-full min-h-[44px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] px-3 text-base text-[#1F2937]"
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleAddWarning('Warning')}
              className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-[#FEF3C7] text-xs font-bold text-[#92400E] border border-[#FDE68A]"
            >
              <AlertTriangle className="h-4 w-4" />
              <span>Add Warning</span>
            </button>
            <button
              type="button"
              onClick={() => void handleAddWarning('Ban')}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#FEF2F2] text-xs font-bold text-[#991B1B] border border-[#FECACA]"
            >
              Instant Ban
            </button>
          </div>
          <p className="text-[11px] text-[#57534E]">
            Teach first, ban last: 3 warnings auto-lock shop for review.
          </p>
        </div>

        {warnings.map((w) => (
          <div
            key={w.id}
            className="rounded-xl bg-[#FAF7F2] px-3 py-2 border border-[#E6DFD3] text-xs"
          >
            <p className="font-bold text-[#991B1B]">
              {w.severity}: {w.reason}
            </p>
            <p className="text-[#57534E]">
              By {w.warned_by} · {new Date(w.created_at).toLocaleDateString('en-IN')}
            </p>
          </div>
        ))}

        {reports.length > 0 && (
          <div className="pt-2 border-t border-[#EFE9DF] space-y-1.5">
            <p className="text-xs font-extrabold text-[#1F2937]">
              Customer Reports ({reports.length})
            </p>
            {reports.map((rep) => (
              <div
                key={rep.id}
                className="rounded-xl bg-[#FEF2F2] px-3 py-2 border border-[#FECACA] text-xs text-[#991B1B]"
              >
                {rep.reason}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
