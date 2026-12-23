import { useEffect, useMemo, useState } from 'react';
import { MessageCircle, Search, X } from 'lucide-react';
import { getOrdersByShopId, saveCustomerNote } from '../lib/shopService';
import { buildDynamicShopUrl } from '../utils/shopUrl';
import { buildWhatsAppUrl } from '../utils/whatsapp';

interface ShareToCustomerModalProps {
  shopId: string | null;
  shopSlug: string;
  shopName: string;
  onClose: () => void;
}

interface CrmRecipient {
  phone: string;
  name: string;
  lastOrderAt: string;
  isSleeping: boolean;
}

interface ContactPickerEntry {
  name?: string[];
  tel?: string[];
}

interface NavigatorWithContacts extends Navigator {
  contacts?: {
    select: (
      properties: string[],
      options?: { multiple?: boolean }
    ) => Promise<ContactPickerEntry[]>;
  };
}

function normalizePhone10(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function ShareToCustomerModal({
  shopId,
  shopSlug,
  shopName,
  onClose,
}: ShareToCustomerModalProps) {
  const [customers, setCustomers] = useState<CrmRecipient[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sendListOpen, setSendListOpen] = useState(false);

  // Share to New Number state
  const [newPhone, setNewPhone] = useState('');
  const [newName, setNewName] = useState('');
  const [newPhoneError, setNewPhoneError] = useState('');
  const [sentNewNumber, setSentNewNumber] = useState(false);
  const [noteSavedMsg, setNoteSavedMsg] = useState('');

  const supportsNativeContacts =
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    'contacts' in navigator &&
    'ContactsManager' in window;

  useEffect(() => {
    if (!shopId) return;
    let active = true;
    setLoading(true);
    void getOrdersByShopId(shopId).then((res) => {
      if (!active) return;
      setLoading(false);
      if (!res.ok) return;

      const map = new Map<string, { name: string; phone: string; lastOrderAt: string }>();
      for (const o of res.orders) {
        const phone = normalizePhone10(o.buyer_phone);
        if (!phone) continue;
        const prev = map.get(phone);
        if (!prev || new Date(o.created_at) > new Date(prev.lastOrderAt)) {
          map.set(phone, {
            phone,
            name: o.buyer_name || prev?.name || 'Customer',
            lastOrderAt: o.created_at,
          });
        }
      }
      const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
      const list: CrmRecipient[] = Array.from(map.values())
        .map((c) => ({
          ...c,
          isSleeping: new Date(c.lastOrderAt).getTime() < thirtyDaysAgo,
        }))
        .sort((a, b) => new Date(b.lastOrderAt).getTime() - new Date(a.lastOrderAt).getTime());

      setCustomers(list);
    });
    return () => {
      active = false;
    };
  }, [shopId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q));
  }, [customers, search]);

  const togglePhone = (phone: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(phone)) next.delete(phone);
      else next.add(phone);
      return next;
    });
  };

  const selectAll = () => {
    setSelected(new Set(filtered.map((c) => c.phone)));
  };

  const selectAllSleeping = () => {
    setSelected(new Set(customers.filter((c) => c.isSleeping).map((c) => c.phone)));
  };

  const shopLink = buildDynamicShopUrl(shopSlug);
  const buildMsg = (name: string) =>
    `Hello ${name || 'friend'}, check my shop: ${shopLink}`;
  const pickInWhatsAppUrl = buildWhatsAppUrl(
    '',
    `Hello! Check out ${shopName}: ${shopLink}`
  );

  const selectedList = customers.filter((c) => selected.has(c.phone));

  const handleSendToSelected = () => {
    if (selectedList.length === 0) return;
    if (selectedList.length === 1) {
      const c = selectedList[0];
      const url = buildWhatsAppUrl(`91${c.phone}`, buildMsg(c.name));
      window.open(url, '_blank', 'noopener,noreferrer');
      onClose();
      return;
    }
    setSendListOpen(true);
  };

  const handleSendNewNumber = () => {
    setNewPhoneError('');
    setNoteSavedMsg('');
    const digits = newPhone.replace(/\D/g, '');
    if (digits.length !== 10) {
      setNewPhoneError('Enter valid 10-digit number');
      return;
    }
    const url = buildWhatsAppUrl(`91${digits}`, buildMsg(newName.trim()));
    window.open(url, '_blank', 'noopener,noreferrer');
    setSentNewNumber(true);
  };

  const handleSaveAsNote = async () => {
    const digits = newPhone.replace(/\D/g, '');
    if (digits.length !== 10) return;
    const noteText = newName.trim()
      ? `${newName.trim()} - Shared shop link`
      : 'Shared shop link';
    const { error } = await saveCustomerNote(shopSlug, digits, noteText);
    if (error) {
      setNoteSavedMsg(error);
    } else {
      setNoteSavedMsg('Saved to Customer Notes!');
    }
  };

  const handlePickContact = async () => {
    const nav = navigator as NavigatorWithContacts;
    if (!nav.contacts || typeof nav.contacts.select !== 'function') {
      return;
    }
    try {
      const picked = await nav.contacts.select(['name', 'tel'], { multiple: false });
      const first = picked?.[0];
      if (!first) return;
      const pickedTel = first.tel?.[0] || '';
      const pickedName = first.name?.[0] || '';
      const digits10 = normalizePhone10(pickedTel);
      if (digits10) setNewPhone(digits10);
      if (pickedName) setNewName(pickedName);
      setNewPhoneError('');
    } catch {
      // User dismissed or cancelled contact picker
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-cust-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#FAF7F2]/90 backdrop-blur-sm p-3"
    >
      <div className="w-full max-w-[440px] rounded-3xl bg-white p-5 shadow-lg border border-[#E6DFD3] space-y-3 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 id="share-cust-title" className="text-lg font-extrabold text-[#1F2937]">
              Select Customer
            </h3>
            <p className="text-xs text-[#57534E]">
              {sendListOpen
                ? 'Tap each customer to send on WhatsApp (1-by-1).'
                : `Share ${shopName} link with new or existing customers.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close select customer modal"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl bg-[#EFE9DF] text-[#1C1917] border border-[#DDD5C7]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Share to New Number Box */}
        {!sendListOpen && (
          <div className="rounded-2xl bg-[#ECFDF5] p-3.5 border border-[#BBF7D0] space-y-2.5">
            <p className="text-sm font-extrabold text-[#15803D]">📱 Share to New Number</p>

            <div className="flex items-center gap-2">
              <span className="inline-flex min-h-[48px] shrink-0 items-center rounded-xl bg-white px-3 text-sm font-bold text-[#1C1917] border border-[#DDD5C7]">
                +91
              </span>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={newPhone}
                onChange={(e) => {
                  setNewPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
                  setNewPhoneError('');
                  setSentNewNumber(false);
                }}
                placeholder="10-digit mobile number"
                className="min-w-0 flex-1 min-h-[48px] rounded-xl border border-[#DDD5C7] bg-white px-3 text-base text-[#1F2937]"
              />
            </div>

            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Name (optional)"
              className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-white px-3 text-base text-[#1F2937]"
            />

            {newPhoneError && (
              <p role="alert" className="text-xs font-bold text-[#991B1B]">
                {newPhoneError}
              </p>
            )}

            <button
              type="button"
              onClick={handleSendNewNumber}
              className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#15803D] px-4 text-sm font-bold text-white shadow-sm"
            >
              <MessageCircle className="h-4 w-4" />
              <span>Send on WhatsApp</span>
            </button>

            {sentNewNumber && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => void handleSaveAsNote()}
                  className="inline-flex w-full min-h-[44px] items-center justify-center rounded-xl bg-white px-3 text-xs font-bold text-[#15803D] border border-[#15803D]"
                >
                  Save as Customer Note
                </button>
                {noteSavedMsg && (
                  <p className="text-center text-xs font-bold text-[#15803D]">{noteSavedMsg}</p>
                )}
              </div>
            )}

            <a
              href={pickInWhatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-white px-3 text-xs font-bold text-[#15803D] border-2 border-[#15803D] transition hover:bg-[#ECFDF5]"
            >
              <MessageCircle className="h-4 w-4 shrink-0" />
              <span>Pick Contact in WhatsApp</span>
            </a>

            {supportsNativeContacts && (
              <button
                type="button"
                onClick={() => void handlePickContact()}
                className="inline-flex w-full min-h-[48px] items-center justify-center rounded-xl bg-[#EFE9DF] px-3 text-xs font-bold text-[#1C1917] border border-[#DDD5C7]"
              >
                📒 Pick from Phone Contacts
              </button>
            )}
          </div>
        )}

        {sendListOpen ? (
          <div className="space-y-2">
            {selectedList.map((c) => (
              <div
                key={c.phone}
                className="flex items-center justify-between gap-2 rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DFD3]"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#1F2937] truncate">{c.name}</p>
                  <p className="text-xs text-[#57534E]">{c.phone}</p>
                </div>
                <a
                  href={buildWhatsAppUrl(`91${c.phone}`, buildMsg(c.name))}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[#15803D] px-3 text-xs font-bold text-white"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span>Send on WhatsApp</span>
                </a>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setSendListOpen(false)}
              className="inline-flex w-full min-h-[48px] items-center justify-center rounded-2xl bg-[#EFE9DF] text-sm font-bold text-[#1C1917] border border-[#DDD5C7]"
            >
              Back to Selection
            </button>
          </div>
        ) : (
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78716C]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or phone..."
                className="w-full min-h-[48px] rounded-xl border border-[#DDD5C7] bg-[#FAF7F2] pl-10 pr-3.5 text-base text-[#1F2937]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={selectAllSleeping}
                className="min-h-[44px] rounded-xl bg-[#EFE9DF] px-2 text-xs font-bold text-[#1C1917] border border-[#DDD5C7]"
              >
                Select All Sleeping
              </button>
              <button
                type="button"
                onClick={selectAll}
                className="min-h-[44px] rounded-xl bg-[#EFE9DF] px-2 text-xs font-bold text-[#1C1917] border border-[#DDD5C7]"
              >
                Select All
              </button>
            </div>

            {loading ? (
              <p className="py-6 text-center text-xs font-semibold text-[#57534E]">
                Loading customers...
              </p>
            ) : filtered.length === 0 ? (
              <p className="rounded-2xl bg-[#FAF7F2] py-6 text-center text-xs font-medium text-[#57534E] border border-[#E6DFD3]">
                No customers found.
              </p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
                {filtered.map((c) => {
                  const checked = selected.has(c.phone);
                  return (
                    <label
                      key={c.phone}
                      className="flex cursor-pointer items-center gap-3 rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DFD3]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePhone(c.phone)}
                        className="h-5 w-5 accent-[#15803D]"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-[#1F2937] truncate">{c.name}</p>
                        <p className="text-xs text-[#57534E]">
                          {c.phone} · Last:{' '}
                          {new Date(c.lastOrderAt).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                          })}
                        </p>
                      </div>
                      {c.isSleeping && (
                        <span className="shrink-0 rounded-full bg-[#FEF2F2] px-2 py-0.5 text-[10px] font-bold text-[#991B1B] border border-[#FECACA]">
                          Sleeping
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              disabled={selectedList.length === 0}
              onClick={handleSendToSelected}
              className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[#15803D] px-4 text-sm font-bold text-white shadow-sm disabled:opacity-50"
            >
              <MessageCircle className="h-4 w-4" />
              <span>Send to Selected ({selectedList.length})</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
