import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  MessageCircle,
  RefreshCw,
  Search,
  StickyNote,
} from 'lucide-react';
import {
  getCustomerNotes,
  getOrdersByShopId,
  saveCustomerNote,
} from '../lib/shopService';
import { DbOrderRecord } from '../types';
import { buildDynamicShopUrl } from '../utils/shopUrl';
import { buildWhatsAppUrl, formatINR } from '../utils/whatsapp';

interface AdminCustomersTabProps {
  shopId: string | null;
  adminPassword?: string;
  shopSlug: string;
  shopName: string;
  onViewOrders: (phone: string) => void;
}

type CustomerStatus = 'VIP' | 'Regular' | 'New' | 'Sleeping';

interface CustomerRow {
  phone: string;
  name: string;
  ordersCount: number;
  totalSpent: number;
  lastOrderAt: string;
  status: CustomerStatus;
}

const STATUS_BADGE: Record<CustomerStatus, string> = {
  VIP: 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]',
  Regular: 'bg-[#ECFDF5] text-[#15803D] border-[#BBF7D0]',
  New: 'bg-[#E0F2FE] text-[#075985] border-[#BAE6FD]',
  Sleeping: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]',
};

function normalizePhone10(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function toIndianWaNumber(phone10: string): string {
  const digits = phone10.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function AdminCustomersTab({
  shopId,
  adminPassword = '',
  shopSlug,
  shopName,
  onViewOrders,
}: AdminCustomersTabProps) {
  const [orders, setOrders] = useState<DbOrderRecord[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [onlySleeping, setOnlySleeping] = useState(false);

  const [editingPhone, setEditingPhone] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingPhone, setSavingPhone] = useState<string | null>(null);
  const [noteStatus, setNoteStatus] = useState<Record<string, string>>({});

  const loadData = useCallback(async () => {
    if (!shopId) return;
    setLoading(true);
    setError('');
    const [ordersRes, notesRes] = await Promise.all([
      getOrdersByShopId(shopId, adminPassword),
      getCustomerNotes(shopSlug),
    ]);
    setLoading(false);

    if (!ordersRes.ok) {
      setError(ordersRes.error);
    } else {
      setOrders(ordersRes.orders);
    }

    if (notesRes.ok) {
      setNotes(notesRes.notes);
    }
  }, [shopId, adminPassword, shopSlug]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const customers: CustomerRow[] = useMemo(() => {
    const map = new Map<
      string,
      { name: string; phone: string; ordersCount: number; totalSpent: number; lastOrderAt: string }
    >();

    for (const o of orders) {
      const phone = normalizePhone10(o.buyer_phone);
      if (!phone) continue;
      const prev = map.get(phone) || {
        name: o.buyer_name || 'Customer',
        phone,
        ordersCount: 0,
        totalSpent: 0,
        lastOrderAt: o.created_at,
      };
      prev.ordersCount += 1;
      if (o.status !== 'Cancelled') {
        prev.totalSpent += Number(o.total) || 0;
      }
      if (new Date(o.created_at) > new Date(prev.lastOrderAt)) {
        prev.lastOrderAt = o.created_at;
        prev.name = o.buyer_name || prev.name;
      }
      map.set(phone, prev);
    }

    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;

    return Array.from(map.values())
      .map((c): CustomerRow => {
        const lastMs = new Date(c.lastOrderAt).getTime();
        let status: CustomerStatus = 'New';
        if (lastMs < thirtyDaysAgo) {
          status = 'Sleeping';
        } else if (c.ordersCount >= 5) {
          status = 'VIP';
        } else if (c.ordersCount >= 2) {
          status = 'Regular';
        }
        return { ...c, status };
      })
      .sort((a, b) => b.totalSpent - a.totalSpent || b.ordersCount - a.ordersCount);
  }, [orders]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (onlySleeping && c.status !== 'Sleeping') return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.phone.includes(q);
    });
  }, [customers, search, onlySleeping]);

  const sleepingCount = customers.filter((c) => c.status === 'Sleeping').length;
  const shopLink = buildDynamicShopUrl(shopSlug);

  const handleSaveNote = async (phone: string) => {
    setSavingPhone(phone);
    const { error: err } = await saveCustomerNote(shopSlug, phone, noteDraft);
    setSavingPhone(null);
    if (err) {
      setNoteStatus((prev) => ({ ...prev, [phone]: err }));
      return;
    }
    setNotes((prev) => ({ ...prev, [phone]: noteDraft.trim() }));
    setEditingPhone(null);
    setNoteStatus((prev) => ({ ...prev, [phone]: 'Saved' }));
    window.setTimeout(() => {
      setNoteStatus((prev) => ({ ...prev, [phone]: '' }));
    }, 1800);
  };

  return (
    <section className="rounded-3xl bg-white p-4 shadow-sm border border-[#E6DFD3] space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold text-[#1F2937]">
            Customers CRM ({customers.length})
          </h2>
          <p className="text-xs text-[#57534E]">Grouped by phone · notes saved in Supabase.</p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#EFE9DF] px-3 text-xs font-bold text-[#1C1917] border border-[#DDD5C7]"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Search + Sleeping Filter */}
      <div className="space-y-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78716C]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or phone..."
            className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] pl-10 pr-3.5 text-base text-[#1F2937] focus:border-[#15803D] focus:bg-white focus:outline-none"
          />
        </div>

        <button
          type="button"
          onClick={() => setOnlySleeping((s) => !s)}
          className={`inline-flex w-full min-h-[44px] items-center justify-center rounded-xl text-xs font-bold border transition ${
            onlySleeping
              ? 'bg-[#15803D] text-white border-[#15803D]'
              : 'bg-[#EFE9DF] text-[#1C1917] border-[#DDD5C7]'
          }`}
        >
          {onlySleeping
            ? `Showing Only Sleeping (${sleepingCount})`
            : `Show Only Sleeping (${sleepingCount})`}
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-[#FEF2F2] px-3.5 py-2.5 text-sm font-bold text-[#991B1B] border border-[#FECACA]"
        >
          {error}
        </p>
      )}

      {!loading && filteredCustomers.length === 0 ? (
        <p className="rounded-2xl bg-[#FAF7F2] px-4 py-6 text-center text-xs font-medium text-[#57534E] border border-[#E6DFD3]">
          {onlySleeping
            ? 'No sleeping customers right now.'
            : 'No sales yet in this period'}
        </p>
      ) : (
        <div className="space-y-3">
          {filteredCustomers.map((c) => {
            const existingNote = notes[c.phone] || '';
            const isEditing = editingPhone === c.phone;

            return (
              <article
                key={c.phone}
                className="rounded-2xl bg-[#FAF7F2] p-3.5 border border-[#E6DFD3] space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-[#1F2937] truncate">{c.name}</p>
                    <p className="text-xs font-semibold text-[#57534E]">{c.phone}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                      STATUS_BADGE[c.status]
                    }`}
                  >
                    {c.status}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl bg-white p-2.5 border border-[#EFE9DF] text-center">
                  <div>
                    <p className="text-[10px] font-semibold text-[#57534E]">Orders</p>
                    <p className="text-sm font-extrabold text-[#1F2937]">{c.ordersCount}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold text-[#57534E]">Spent</p>
                    <p className="text-sm font-extrabold text-[#15803D]">
                      {formatINR(c.totalSpent)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold text-[#57534E]">Last Order</p>
                    <p className="text-xs font-bold text-[#1F2937]">
                      {new Date(c.lastOrderAt).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                      })}
                    </p>
                  </div>
                </div>

                {existingNote && !isEditing && (
                  <p className="rounded-xl bg-[#ECFDF5] px-3 py-2 text-xs font-medium text-[#1F2937] border border-[#BBF7D0]">
                    Note: {existingNote}
                  </p>
                )}

                {isEditing && (
                  <div className="space-y-2">
                    <textarea
                      rows={2}
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="Add customer note..."
                      className="w-full rounded-xl border border-[#DDD5C7] bg-white px-3 py-2 text-base text-[#1F2937]"
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={savingPhone === c.phone}
                        onClick={() => void handleSaveNote(c.phone)}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-[#15803D] px-3 text-xs font-bold text-white"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>{savingPhone === c.phone ? 'Saving...' : 'Save Note'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingPhone(null)}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#EFE9DF] px-3 text-xs font-bold text-[#1C1917] border border-[#DDD5C7]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {noteStatus[c.phone] && (
                  <p className="text-xs font-semibold text-[#15803D]">{noteStatus[c.phone]}</p>
                )}

                <div className="grid grid-cols-3 gap-1.5">
                  <a
                    href={buildWhatsAppUrl(
                      toIndianWaNumber(c.phone),
                      `Hello ${c.name}, thank you for ordering from ${shopName}!`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-[#15803D] px-2 text-xs font-bold text-white"
                  >
                    <MessageCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>WhatsApp</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => onViewOrders(c.phone)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#EFE9DF] px-2 text-xs font-bold text-[#1C1917] border border-[#DDD5C7]"
                  >
                    View Orders
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingPhone(c.phone);
                      setNoteDraft(existingNote);
                    }}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl bg-[#EFE9DF] px-2 text-xs font-bold text-[#1C1917] border border-[#DDD5C7]"
                  >
                    <StickyNote className="h-3.5 w-3.5 shrink-0" />
                    <span>Note</span>
                  </button>
                </div>

                {c.status === 'Sleeping' && (
                  <a
                    href={buildWhatsAppUrl(
                      toIndianWaNumber(c.phone),
                      `Hello ${c.name}, we miss you at ${shopName}! Fresh stock today, order here: ${shopLink}`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex w-full min-h-[48px] items-center justify-center gap-1.5 rounded-xl bg-[#15803D] px-3 text-xs font-bold text-white shadow-sm"
                  >
                    <MessageCircle className="h-4 w-4 shrink-0" />
                    <span>Send Come Back</span>
                  </a>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
