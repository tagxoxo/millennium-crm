"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  formatVaTime,
  VA_CARRIER_LABELS,
  VA_CARRIERS,
  VA_FORM_REQUEST_TYPES,
  VA_REQUEST_TYPE_LABELS,
  type VaCarrier,
  type VaFormRequestType,
  type VaLanguage,
  type VaRequest,
  type VaStatus,
} from "@/lib/va";
import CancelOutreachTracker from "@/components/va-cancels/CancelOutreachTracker";
import InboundLeadTracker from "@/components/va-inbound/InboundLeadTracker";
import type { CancelOutreach } from "@/lib/vaCancelOutreach";
import { getTrackerState } from "@/lib/vaCancelOutreach";
import type { InboundLead } from "@/lib/vaInboundOutreach";
import { getInboundTrackerState } from "@/lib/vaInboundOutreach";
import VaCallScript from "./VaCallScript";
import {
  answersFromRecord,
  buildNewQuoteIntake,
  emptyQuoteAnswers,
  emptyScriptAnswers,
  quoteLienholderError,
  VA_POLICY_SCRIPT_ITEMS,
  type VaIntakeAnswer,
  type VaScriptTab,
} from "@/lib/vaScript";
import {
  CARD_NUMBER_LABEL,
  emptyPaymentCard,
  paymentCardError,
  type PaymentCardInput,
} from "@/lib/vaPayment";

const inputClass =
  "w-full px-4 py-2.5 bg-navy border border-navy-lighter rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-accent text-sm";

const STATUS_PILL: Record<VaStatus, string> = {
  pending: "bg-red-500/15 text-red-300 border-red-500/40",
  sent_to_agent: "bg-red-500/15 text-red-300 border-red-500/40",
  completed: "bg-green-500/15 text-green-300 border-green-500/40",
};

const STATUS_LABEL: Record<VaStatus, string> = {
  pending: "Pending",
  sent_to_agent: "Pending",
  completed: "Completed",
};

function StatusPill({ status }: { status: VaStatus }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${STATUS_PILL[status]}`}
    >
      {STATUS_LABEL[status]}
    </span>
  );
}

export default function VaPortal({
  requests,
  cancels,
  inbound,
  vaEmail,
  initialTab,
}: {
  requests: VaRequest[];
  cancels: CancelOutreach[];
  inbound: InboundLead[];
  vaEmail: string;
  initialTab: "requests" | "cancels" | "inbound";
}) {
  const router = useRouter();
  const [desk, setDesk] = useState<"requests" | "cancels" | "inbound">(initialTab);
  const dueCancelCount = cancels.filter((row) => {
    const kind = getTrackerState(row).kind;
    return kind === "due_today" || kind === "overdue";
  }).length;
  const dueInboundCount = inbound.filter((row) => {
    const kind = getInboundTrackerState(row).kind;
    return kind === "due_today" || kind === "overdue";
  }).length;
  const [callerName, setCallerName] = useState("");
  const [policyNumber, setPolicyNumber] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [email, setEmail] = useState("");
  const [requestType, setRequestType] = useState<VaFormRequestType | "">("");
  const [carrier, setCarrier] = useState<VaCarrier | "">("");
  const [language, setLanguage] = useState<VaLanguage>("english");
  const [notes, setNotes] = useState("");
  const [scriptTab, setScriptTab] = useState<VaScriptTab>("greeting");
  const [paymentCarrier, setPaymentCarrier] = useState<VaCarrier | null>(null);
  const [paymentNotes, setPaymentNotes] = useState("");
  const [paymentCard, setPaymentCard] = useState<PaymentCardInput>(emptyPaymentCard());
  const [policyAnswers, setPolicyAnswers] = useState(() =>
    emptyScriptAnswers(VA_POLICY_SCRIPT_ITEMS)
  );
  const [quoteAnswers, setQuoteAnswers] = useState(() => emptyQuoteAnswers());
  const [policyEmailedOnCall, setPolicyEmailedOnCall] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  function clearForm() {
    setCallerName("");
    setPolicyNumber("");
    setPhoneNumber("");
    setEmail("");
    setRequestType("");
    setCarrier("");
    setLanguage("english");
    setNotes("");
    setScriptTab("greeting");
    setPaymentCarrier(null);
    setPaymentNotes("");
    setPaymentCard(emptyPaymentCard());
    setPolicyAnswers(emptyScriptAnswers(VA_POLICY_SCRIPT_ITEMS));
    setQuoteAnswers(emptyQuoteAnswers());
    setPolicyEmailedOnCall(false);
  }

  function guessCarrier(value: string): VaCarrier | "" {
    const text = value.toLowerCase();
    if (text.includes("trexis")) return "trexis";
    if (text.includes("progressive")) return "progressive";
    if (text.includes("safeway")) return "safeway";
    return "";
  }

  function handleScriptTab(tab: VaScriptTab) {
    setScriptTab(tab);
    if (tab === "info") setRequestType("info");
    if (tab === "payment") setRequestType("payment");
    if (tab === "policy") setRequestType("policy_change");
    if (tab === "quote") setRequestType("new_quote");
  }

  function handleRequestType(value: VaFormRequestType | "") {
    setRequestType(value);
    if (value === "info") setScriptTab("info");
    if (value === "payment") setScriptTab("payment");
    if (value === "policy_change") setScriptTab("policy");
    if (value === "new_quote") setScriptTab("quote");
  }

  function handlePaymentCarrier(value: VaCarrier) {
    setPaymentCarrier(value);
    setCarrier(value);
  }

  function handlePaymentCard(field: keyof PaymentCardInput, value: string) {
    setPaymentCard((current) => ({ ...current, [field]: value }));
  }

  function handlePolicyAnswer(key: string, value: string) {
    setPolicyAnswers((current) => ({ ...current, [key]: value }));
    if (key === "full_name") setCallerName(value);
    if (key === "policy_number") setPolicyNumber(value);
    if (key === "phone_number") setPhoneNumber(value);
    if (key === "email") setEmail(value);
    if (key === "carrier") {
      const matched = guessCarrier(value);
      if (matched) setCarrier(matched);
    }
  }

  function handleQuoteAnswer(key: string, value: string) {
    setQuoteAnswers((current) => ({ ...current, [key]: value }));
    if (key === "full_name") setCallerName(value);
  }

  function buildIntake(): VaIntakeAnswer[] {
    if (requestType === "payment") {
      const rows: VaIntakeAnswer[] = [];
      if (paymentCarrier) {
        rows.push({
          label: "Carrier",
          answer: VA_CARRIER_LABELS[paymentCarrier],
        });
      }
      if (paymentNotes.trim()) {
        rows.push({ label: "Payment notes", answer: paymentNotes.trim() });
      }
      return rows;
    }
    if (requestType === "policy_change") {
      const rows = answersFromRecord(VA_POLICY_SCRIPT_ITEMS, policyAnswers);
      if (policyEmailedOnCall) {
        rows.push({
          label: "Emailed summary on this call",
          answer: "Yes",
        });
      }
      return rows;
    }
    if (requestType === "new_quote") {
      return buildNewQuoteIntake(quoteAnswers);
    }
    return [];
  }

  const policyNeedsEmailOnCall =
    requestType === "policy_change" && !policyEmailedOnCall;
  const paymentNeedsCard =
    requestType === "payment" ? paymentCardError(paymentCard) : null;
  const infoNeedsNotes = requestType === "info" && !notes.trim();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (policyNeedsEmailOnCall) {
      setError("Email the insured a summary on this call first, then submit.");
      setScriptTab("policy");
      return;
    }
    if (requestType === "payment" && paymentNeedsCard) {
      setError(paymentNeedsCard);
      setScriptTab("payment");
      return;
    }
    if (requestType === "info" && !notes.trim()) {
      setError("Write what they asked on the Info tab, then submit.");
      setScriptTab("info");
      return;
    }
    if (requestType === "new_quote") {
      const lienholderError = quoteLienholderError(quoteAnswers);
      if (lienholderError) {
        setError(lienholderError);
        setScriptTab("quote");
        return;
      }
    }
    setSaving(true);
    setError(null);
    setSuccess(false);

    try {
      const res = await fetch("/api/va/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caller_name: callerName,
          policy_number: policyNumber,
          phone_number: phoneNumber,
          email,
          request_type: requestType,
          carrier,
          language,
          notes,
          intake: buildIntake(),
          payment_card: requestType === "payment" ? paymentCard : undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Failed to submit request.");

      clearForm();
      setSuccess(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit request.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSignOut() {
    await fetch("/api/va/auth", { method: "DELETE" });
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-navy">
      <div className={desk === "requests" ? "lg:pr-[380px]" : ""}>
        <div className="max-w-5xl mx-auto p-4 md:p-8 space-y-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold text-white">VA Desk</h1>
            <p className="text-gray-400 text-sm mt-1">
              {desk === "cancels"
                ? "Call people whose policy canceled — follow the 8-day cadence"
                : desk === "inbound"
                  ? "Call website quote leads — live transfer to Jacob"
                  : "Log calls and track today's queue"}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-gray-500">{vaEmail}</p>
            <button
              type="button"
              onClick={handleSignOut}
              className="text-xs text-gray-400 hover:text-white mt-1"
            >
              Sign out
            </button>
          </div>
        </div>

        <div className="inline-flex rounded-xl border border-navy-lighter overflow-hidden">
          <button
            type="button"
            onClick={() => setDesk("requests")}
            className={`px-4 py-2 text-sm font-medium ${
              desk === "requests"
                ? "bg-accent text-white"
                : "bg-navy-light text-gray-400 hover:text-white"
            }`}
          >
            Incoming calls
          </button>
          <button
            type="button"
            onClick={() => setDesk("cancels")}
            className={`px-4 py-2 text-sm font-medium inline-flex items-center gap-2 ${
              desk === "cancels"
                ? "bg-accent text-white"
                : "bg-navy-light text-gray-400 hover:text-white"
            }`}
          >
            Canceled policies
            {dueCancelCount > 0 && (
              <span className="min-w-[1.25rem] h-5 px-1 rounded-full bg-white/15 text-[11px] font-semibold flex items-center justify-center">
                {dueCancelCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setDesk("inbound")}
            className={`px-4 py-2 text-sm font-medium inline-flex items-center gap-2 ${
              desk === "inbound"
                ? "bg-accent text-white"
                : "bg-navy-light text-gray-400 hover:text-white"
            }`}
          >
            Inbound
            {dueInboundCount > 0 && (
              <span className="min-w-[1.25rem] h-5 px-1 rounded-full bg-white/15 text-[11px] font-semibold flex items-center justify-center">
                {dueInboundCount}
              </span>
            )}
          </button>
        </div>

        {desk === "cancels" ? (
          <CancelOutreachTracker rows={cancels} mode="va" />
        ) : desk === "inbound" ? (
          <InboundLeadTracker rows={inbound} mode="va" />
        ) : (
          <>
        <section className="bg-navy-light border border-navy-lighter rounded-xl p-5 md:p-6">
          <h2 className="text-lg font-semibold text-white mb-4">New Request</h2>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-gray-400 mb-1">Caller name *</label>
                <input
                  type="text"
                  required
                  value={callerName}
                  onChange={(e) => setCallerName(e.target.value)}
                  placeholder="Maria Lopez"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Policy number</label>
                <input
                  type="text"
                  value={policyNumber}
                  onChange={(e) => setPolicyNumber(e.target.value)}
                  placeholder="Optional"
                  className={inputClass}
                />
              </div>
              <div className="space-y-4">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">Phone number</label>
                  <input
                    type="tel"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="931-555-0100"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Optional"
                    className={inputClass}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Request type *</label>
                <select
                  required
                  value={requestType}
                  onChange={(e) =>
                    handleRequestType(e.target.value as VaFormRequestType | "")
                  }
                  className={inputClass}
                >
                  <option value="">Select…</option>
                  {VA_FORM_REQUEST_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {VA_REQUEST_TYPE_LABELS[type]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Carrier *</label>
                <select
                  required
                  value={carrier}
                  onChange={(e) => setCarrier(e.target.value as VaCarrier | "")}
                  className={inputClass}
                >
                  <option value="">Select…</option>
                  {VA_CARRIERS.map((value) => (
                    <option key={value} value={value}>
                      {VA_CARRIER_LABELS[value]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <p className="block text-xs text-gray-400 mb-1">Language</p>
              <div className="inline-flex rounded-lg border border-navy-lighter overflow-hidden">
                <button
                  type="button"
                  onClick={() => setLanguage("english")}
                  className={`px-4 py-2 text-sm ${
                    language === "english"
                      ? "bg-accent text-white"
                      : "bg-navy text-gray-400 hover:text-white"
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage("spanish")}
                  className={`px-4 py-2 text-sm ${
                    language === "spanish"
                      ? "bg-accent text-white"
                      : "bg-navy text-gray-400 hover:text-white"
                  }`}
                >
                  Spanish
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs text-gray-400 mb-1">Notes</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                placeholder="Anything extra — answers from the Call Script are saved with the ticket"
                className={`${inputClass} resize-y min-h-[80px]`}
              />
            </div>

            {policyNeedsEmailOnCall && (
              <p className="text-red-400 text-sm font-medium">
                Email the change summary on this call first (red box on the Call Script), then submit.
              </p>
            )}
            {paymentNeedsCard && requestType === "payment" && (
              <p className="text-red-400 text-sm font-medium">
                Enter the card details on the Payment tab, then submit.
              </p>
            )}
            {infoNeedsNotes && (
              <p className="text-red-400 text-sm font-medium">
                Write what they asked on the Info tab, then submit.
              </p>
            )}
            {error && <p className="text-red-400 text-sm">{error}</p>}
            {success && (
              <p className="text-green-400 text-sm">Request submitted.</p>
            )}

            <button
              type="submit"
              disabled={saving || policyNeedsEmailOnCall || Boolean(paymentNeedsCard) || infoNeedsNotes}
              className="px-5 py-2.5 bg-accent hover:bg-accent-hover text-white font-medium rounded-lg transition-colors disabled:opacity-50"
            >
              {saving ? "Submitting..." : "Submit request"}
            </button>
          </form>
        </section>

        <section>
          <h2 className="text-lg font-semibold text-white mb-4">
            Today&apos;s queue
            <span className="text-sm font-normal text-gray-400 ml-2">
              {requests.length} {requests.length === 1 ? "request" : "requests"}
            </span>
          </h2>

          {requests.length === 0 ? (
            <div className="bg-navy-light border border-navy-lighter rounded-xl p-8 text-center">
              <p className="text-gray-400">No requests yet today.</p>
            </div>
          ) : (
            <div className="bg-navy-light border border-navy-lighter rounded-xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-navy-lighter text-gray-400 text-left">
                    <th className="px-4 py-3 font-medium">Time</th>
                    <th className="px-4 py-3 font-medium">Caller name</th>
                    <th className="px-4 py-3 font-medium">Policy #</th>
                    <th className="px-4 py-3 font-medium">Request type</th>
                    <th className="px-4 py-3 font-medium">Carrier</th>
                    <th className="px-4 py-3 font-medium">Language</th>
                    <th className="px-4 py-3 font-medium">Card</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {requests.map((row) => (
                    <tr
                      key={row.id}
                      className="border-b border-navy-lighter/50 last:border-0"
                    >
                      <td className="px-4 py-3 text-gray-300 whitespace-nowrap">
                        {formatVaTime(row.created_at)}
                      </td>
                      <td className="px-4 py-3 text-white font-medium">
                        {row.caller_name}
                      </td>
                      <td className="px-4 py-3 text-gray-300">
                        {row.policy_number || "—"}
                      </td>
                      <td className="px-4 py-3 text-gray-300">
                        {VA_REQUEST_TYPE_LABELS[row.request_type] ?? row.request_type}
                      </td>
                      <td className="px-4 py-3 text-gray-300">
                        {row.carrier ? VA_CARRIER_LABELS[row.carrier] : "—"}
                      </td>
                      <td className="px-4 py-3 text-gray-300 capitalize">
                        {row.language}
                      </td>
                      <td className="px-4 py-3 text-gray-300 font-mono">
                        {row.intake.find((item) => item.label === CARD_NUMBER_LABEL)
                          ?.answer ?? "—"}
                      </td>
                      <td className="px-4 py-3">
                        <StatusPill status={row.status} />
                      </td>
                      <td className="px-4 py-3 text-gray-400 max-w-xs truncate">
                        {row.notes || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
          </>
        )}
        </div>
      </div>
      {desk === "requests" && (
      <VaCallScript
        tab={scriptTab}
        onTabChange={handleScriptTab}
        infoNotes={notes}
        onInfoNotes={setNotes}
        paymentCarrier={paymentCarrier}
        onPaymentCarrier={handlePaymentCarrier}
        paymentNotes={paymentNotes}
        onPaymentNotes={setPaymentNotes}
        paymentCard={paymentCard}
        onPaymentCard={handlePaymentCard}
        policyAnswers={policyAnswers}
        onPolicyAnswer={handlePolicyAnswer}
        policyEmailedOnCall={policyEmailedOnCall}
        onPolicyEmailedOnCall={setPolicyEmailedOnCall}
        quoteAnswers={quoteAnswers}
        onQuoteAnswer={handleQuoteAnswer}
      />
      )}
    </div>
  );
}
