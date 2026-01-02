"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  activeLeases,
  seedLeads,
  tenantProfiles,
  type Lead,
  type Lease,
} from "@/data/tenancies";
import { inventorySheet } from "@/data/inventory";
import { vendorList } from "@/data/vendors";
import {
  craftGuarantorAlert,
  craftRecoveryMessage,
  craftWhatsAppReminder,
  daysUntil,
  detectAggressiveSentiment,
  faultInsights,
  isTMinusFive,
  isValidCnic,
  rentWithLegalIncrease,
  selfFixPlaybook,
} from "@/utils/businessLogic";
import { differenceInCalendarDays, format } from "date-fns";

type TourBooking = {
  leadId: string;
  inventoryId: string;
  scheduledFor: string;
  note?: string;
};

type FinanceCheckpoint = {
  securityDeposit: boolean;
  firstRent: boolean;
};

const leadResponseTemplate = (lead: Lead, matchCount: number): string => {
  const intro =
    lead.source === "WhatsApp"
      ? `Salam ${lead.name}! Agent Pro yahan, aap ka message receive ho gaya hai.`
      : `Dear ${lead.name}, thank you for reaching out to Agent Pro.`;

  const qualification = `We have ${matchCount} curated option${matchCount === 1 ? "" : "s"} aligned with your PKR ${lead.budgetMin.toLocaleString()}-${lead.budgetMax.toLocaleString()} budget in ${lead.preferredSociety} ${lead.preferredBlock}.`;

  const closing =
    lead.source === "WhatsApp"
      ? "Aap se thori der mein tour slots share karta hun. Koi urgent sawal ho to voice note drop kardain."
      : "Expect a curated tour plan within the next 30 minutes. Let us know if you have any immediate questions.";

  return `${intro}\n${qualification}\n${closing}`;
};

const parseVisionText = (text: string) => {
  const nameMatch = text.match(/Name[:\s]+([A-Za-z ]{3,})/i);
  const cnicMatch = text.match(/(\d{5})[-\s]?(\d{7})[-\s]?(\d)/);
  const expiryMatch = text.match(/Exp(?:iry|\.|:)?\s*(\d{4}[-/]\d{2}[-/]\d{2})/i);
  const cnic = cnicMatch ? `${cnicMatch[1]}${cnicMatch[2]}${cnicMatch[3]}` : "";
  return {
    name: nameMatch ? nameMatch[1].trim() : "",
    cnic,
    expiry: expiryMatch ? expiryMatch[1].replaceAll("/", "-") : "",
  };
};

const formatCurrency = (value: number) =>
  `PKR ${value.toLocaleString("en-PK", { maximumFractionDigits: 0 })}`;

const findLeaseById = (leaseId: string): Lease | undefined =>
  activeLeases.find((lease) => lease.id === leaseId);

export default function AgentDashboard() {
  const [leads, setLeads] = useState<Lead[]>(seedLeads);
  const [selectedLeadId, setSelectedLeadId] = useState<string>(seedLeads[0]?.id ?? "");
  const [leadResponse, setLeadResponse] = useState<string>("");
  const [tourBookings, setTourBookings] = useState<TourBooking[]>([]);
  const [idText, setIdText] = useState<string>("");
  const [selectedTenantId, setSelectedTenantId] = useState<string>(tenantProfiles[0]?.id ?? "");
  const [parsedTenant, setParsedTenant] = useState<{ name: string; cnic: string; expiry: string }>();
  const [cnicVerified, setCnicVerified] = useState<Record<string, boolean>>({});
  const [financeStatuses, setFinanceStatuses] = useState<Record<string, FinanceCheckpoint>>({});
  const [videosNotes, setVideosNotes] = useState<string>("");
  const [triageIssue, setTriageIssue] = useState<"UPS" | "Geyser" | "Water Motor" | "Air Conditioner">("UPS");
  const [triageSeverity, setTriageSeverity] = useState<"Low" | "Medium" | "High">("Medium");
  const [conversationLog, setConversationLog] = useState<string>("");
  const [generatedReport, setGeneratedReport] = useState<string>("");

  const selectedLead = useMemo(
    () => leads.find((lead) => lead.id === selectedLeadId),
    [leads, selectedLeadId],
  );

  const selectedTenant = useMemo(
    () => tenantProfiles.find((tenant) => tenant.id === selectedTenantId),
    [selectedTenantId],
  );

  const selectedLease = useMemo(() => {
    if (!selectedTenant) return undefined;
    return findLeaseById(selectedTenant.leaseId);
  }, [selectedTenant]);

  const leadMatches = useMemo(() => {
    if (!selectedLead) return [];
    return inventorySheet.filter(
      (item) =>
        item.society.toLowerCase().includes(selectedLead.preferredSociety.toLowerCase()) &&
        item.sector.toLowerCase().includes(selectedLead.preferredBlock.toLowerCase()) &&
        item.rent >= selectedLead.budgetMin &&
        item.rent <= selectedLead.budgetMax,
    );
  }, [selectedLead]);

  const delinquentLeases = useMemo(
    () => activeLeases.filter((lease) => lease.status !== "Current"),
    [],
  );

  const renewalCandidates = useMemo(
    () => activeLeases.filter((lease) => daysUntil(lease.endDate) <= 90),
    [],
  );

  const handleLeadCapture = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const newLead: Lead = {
      id: `LEAD-${String(leads.length + 1).padStart(3, "0")}`,
      receivedAt: new Date().toISOString(),
      name: String(formData.get("name") ?? "Prospect"),
      phone: String(formData.get("phone") ?? ""),
      source: (formData.get("source") as Lead["source"]) ?? "WhatsApp",
      message: String(formData.get("message") ?? ""),
      budgetMin: Number(formData.get("budgetMin") ?? 0),
      budgetMax: Number(formData.get("budgetMax") ?? 0),
      familySize: Number(formData.get("familySize") ?? 0),
      preferredSociety: String(formData.get("society") ?? ""),
      preferredBlock: String(formData.get("block") ?? ""),
      status: "New",
      notes: "",
    };

    const matches = inventorySheet.filter(
      (item) =>
        item.society.toLowerCase().includes(newLead.preferredSociety.toLowerCase()) &&
        item.sector.toLowerCase().includes(newLead.preferredBlock.toLowerCase()) &&
        item.rent >= newLead.budgetMin &&
        item.rent <= newLead.budgetMax,
    );

    const autoStatus: Lead["status"] =
      matches.length >= 1 ? "Qualified" : "Rejected";

    const enrichedLead = { ...newLead, status: autoStatus, notes: "Auto-qualified via inventory sync." };

    setLeads((prev) => [enrichedLead, ...prev]);
    setSelectedLeadId(enrichedLead.id);
    setLeadResponse(leadResponseTemplate(enrichedLead, matches.length));
    event.currentTarget.reset();
  };

  const handleTourBooking = (inventoryId: string, leadId: string) => {
    const slotDate = new Date();
    slotDate.setDate(slotDate.getDate() + 1);
    slotDate.setHours(16, 0, 0, 0);
    const booking: TourBooking = {
      leadId,
      inventoryId,
      scheduledFor: slotDate.toISOString(),
      note: "Google Maps pin auto-shared with client.",
    };
    setTourBookings((prev) => [booking, ...prev]);
    setLeads((prev) =>
      prev.map((lead) =>
        lead.id === leadId ? { ...lead, status: "Tour Scheduled" } : lead,
      ),
    );
  };

  const handleVisionExtraction = () => {
    const parsed = parseVisionText(idText);
    setParsedTenant(parsed);
    if (selectedTenant) {
      setCnicVerified((prev) => ({
        ...prev,
        [selectedTenant.id]: Boolean(parsed.cnic && isValidCnic(parsed.cnic)),
      }));
    }
  };

  const toggleFinanceCheckpoint = (leaseId: string, checkpoint: keyof FinanceCheckpoint) => {
    setFinanceStatuses((prev) => {
      const current = prev[leaseId] ?? { securityDeposit: false, firstRent: false };
      return {
        ...prev,
        [leaseId]: {
          ...current,
          [checkpoint]: !current[checkpoint],
        },
      };
    });
  };

  const generateMaintenanceDispatch = () => {
    const instructions = selfFixPlaybook[triageIssue];
    const insight = faultInsights[triageIssue];
    const vendor = vendorList.find((item) => item.service === triageIssue) ?? vendorList[0];
    return {
      instructions,
      insight,
      vendor,
    };
  };

  const buildUnitHealthReport = (lease: Lease) => {
    const tenant = tenantProfiles.find((profile) => profile.leaseId === lease.id);
    if (!tenant) return;
    const outstanding =
      lease.lastRentPaidOn && lease.nextRentDueOn
        ? differenceInCalendarDays(new Date(), new Date(lease.lastRentPaidOn)) > 35
          ? lease.monthlyRent
          : 0
        : lease.monthlyRent;

    const reportLines = [
      `Unit Health Report — ${format(new Date(), "MMMM yyyy")}`,
      `Unit: ${lease.inventoryId}`,
      `Tenant: ${tenant.name} (${tenant.cnic})`,
      `Lease Term: ${format(new Date(lease.startDate), "dd MMM yyyy")} → ${format(new Date(lease.endDate), "dd MMM yyyy")}`,
      `Rent Status: ${lease.status}`,
      `Last Payment: ${lease.lastRentPaidOn ? format(new Date(lease.lastRentPaidOn), "dd MMM yyyy") : "No payment on record"}`,
      `Outstanding: ${formatCurrency(outstanding)}`,
      "Maintenance Activity:",
      ...lease.maintenanceLog.map(
        (log) =>
          `• ${log.reportedOn}: ${log.issue}${log.resolvedOn ? ` → Resolved ${log.resolvedOn} (${log.resolution ?? "Pending feedback"})` : " (Dispatch pending)"}`,
      ),
      `Next Steps: ${
        lease.status === "Delinquent"
          ? "Recovery Mode active, guarantor notification scheduled."
          : "Routine check-in aligned with SLA."
      }`,
    ];
    setGeneratedReport(reportLines.join("\n"));
  };

  const maintenanceDispatch = generateMaintenanceDispatch();

  const whatsappReminders = useMemo(
    () =>
      activeLeases
        .filter((lease) => isTMinusFive(lease.nextRentDueOn))
        .map((lease) => {
          const tenant = tenantProfiles.find((profile) => profile.leaseId === lease.id);
          if (!tenant) return null;
          return {
            leaseId: lease.id,
            tenantName: tenant.name,
            message: craftWhatsAppReminder({
              tenantName: tenant.name,
              dueDate: lease.nextRentDueOn,
              amount: lease.monthlyRent,
            }),
          };
        })
        .filter(Boolean) as { leaseId: string; tenantName: string; message: string }[],
    [],
  );

  const legalEscalationFlag = detectAggressiveSentiment(conversationLog);

  return (
    <div className="min-h-screen bg-slate-950 pb-32 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/70 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-6 py-6">
          <span className="text-xs font-mono uppercase tracking-[0.4em] text-emerald-300">
            Agent Pro
          </span>
          <h1 className="text-3xl font-semibold leading-tight">
            Autonomous Operations Command — Pakistan Real Estate
          </h1>
          <p className="max-w-3xl text-sm text-slate-400">
            Lead capture, legal compliance, resident care, and retention — orchestrated with automated SOPs aligned to the Punjab &amp; Sindh Rented Premises Act.
          </p>
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-12 px-6 pt-10">
        <section className="rounded-2xl border border-slate-800 bg-slate-900/50 shadow-lg shadow-slate-950/60">
          <div className="border-b border-slate-800 px-6 py-4">
            <h2 className="text-lg font-semibold text-emerald-300">Module 1 · The Hunter (Pre-Lease)</h2>
            <p className="text-sm text-slate-400">
              30-second responses, vetting, and tour orchestration.
            </p>
          </div>
          <div className="grid gap-8 px-6 py-6 md:grid-cols-5">
            <div className="md:col-span-2 space-y-4">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-300">Capture Lead</h3>
              <form
                className="space-y-3 text-sm text-slate-200"
                onSubmit={handleLeadCapture}
              >
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1 text-[0.7rem] uppercase tracking-wide">
                    Name
                    <input
                      required
                      name="name"
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-emerald-400"
                      placeholder="Prospect Name"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[0.7rem] uppercase tracking-wide">
                    Phone
                    <input
                      required
                      name="phone"
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-emerald-400"
                      placeholder="+92 XXX XXXXXXX"
                    />
                  </label>
                </div>
                <label className="flex flex-col gap-1 text-[0.7rem] uppercase tracking-wide">
                  Source
                  <select
                    name="source"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-emerald-400"
                  >
                    <option value="WhatsApp">WhatsApp</option>
                    <option value="Zameen">Zameen</option>
                    <option value="Graana">Graana</option>
                  </select>
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1 text-[0.7rem] uppercase tracking-wide">
                    Budget Min
                    <input
                      required
                      type="number"
                      name="budgetMin"
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-emerald-400"
                      placeholder="150000"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[0.7rem] uppercase tracking-wide">
                    Budget Max
                    <input
                      required
                      type="number"
                      name="budgetMax"
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-emerald-400"
                      placeholder="275000"
                    />
                  </label>
                </div>
                <label className="flex flex-col gap-1 text-[0.7rem] uppercase tracking-wide">
                  Family Size
                  <input
                    required
                    type="number"
                    min={1}
                    name="familySize"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-emerald-400"
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1 text-[0.7rem] uppercase tracking-wide">
                    Society
                    <input
                      required
                      name="society"
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-emerald-400"
                      placeholder="DHA"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[0.7rem] uppercase tracking-wide">
                    Sector / Block
                    <input
                      required
                      name="block"
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-emerald-400"
                      placeholder="Phase 6"
                    />
                  </label>
                </div>
                <label className="flex flex-col gap-1 text-[0.7rem] uppercase tracking-wide">
                  Initial Message
                  <textarea
                    required
                    name="message"
                    className="h-20 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-emerald-400"
                    placeholder="Share details from Zameen/Graana/WhatsApp here"
                  />
                </label>
                <button
                  type="submit"
                  className="w-full rounded-lg bg-emerald-400/90 py-2 text-sm font-semibold text-slate-900 transition hover:bg-emerald-300"
                >
                  Auto-Qualify Lead
                </button>
              </form>
              {leadResponse && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-400/10 p-3 text-xs text-emerald-100">
                  <p className="font-mono text-[0.65rem] uppercase text-emerald-300">30-Second Response Draft</p>
                  <pre className="mt-2 whitespace-pre-wrap font-sans text-[0.8rem] leading-5">
                    {leadResponse}
                  </pre>
                </div>
              )}
            </div>

            <div className="md:col-span-3 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-300">
                  Pipeline
                </h3>
                <select
                  value={selectedLeadId}
                  onChange={(event) => setSelectedLeadId(event.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs uppercase tracking-wide text-slate-300 outline-none focus:border-emerald-400"
                >
                  {leads.map((lead) => (
                    <option key={lead.id} value={lead.id}>
                      {lead.id} · {lead.name} ({lead.source})
                    </option>
                  ))}
                </select>
              </div>
              {selectedLead && (
                <div className="space-y-6 rounded-xl border border-slate-800 bg-slate-950/50 p-4">
                  <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
                    <span className="rounded-full border border-emerald-400/60 bg-emerald-500/10 px-3 py-1 text-emerald-200">
                      {selectedLead.status}
                    </span>
                    <span className="rounded-full border border-slate-700 px-3 py-1 text-slate-300">
                      {format(new Date(selectedLead.receivedAt), "dd MMM·HH:mm")}
                    </span>
                    <span className="rounded-full border border-slate-700 px-3 py-1 text-slate-300">
                      Family Size: {selectedLead.familySize}
                    </span>
                    <span className="rounded-full border border-slate-700 px-3 py-1 text-slate-300">
                      Budget: {formatCurrency(selectedLead.budgetMin)} — {formatCurrency(selectedLead.budgetMax)}
                    </span>
                  </div>

                  <article className="space-y-3 text-xs text-slate-300">
                    <p>{selectedLead.message}</p>
                    <p className="text-slate-500">Notes: {selectedLead.notes || "—"}</p>
                  </article>

                  <div className="space-y-3">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                      Matched Inventory ({leadMatches.length})
                    </h4>
                    <div className="grid gap-3 md:grid-cols-2">
                      {leadMatches.map((item) => (
                        <div
                          key={item.id}
                          className="flex flex-col gap-2 rounded-lg border border-slate-800 bg-slate-900/60 p-3"
                        >
                          <div className="flex justify-between text-xs font-semibold text-slate-200">
                            <span>{item.propertyType}</span>
                            <span>{formatCurrency(item.rent)}</span>
                          </div>
                          <p className="text-[0.75rem] text-slate-400">
                            {item.city} · {item.society} {item.sector} · {item.block}
                          </p>
                          <p className="text-[0.7rem] text-slate-500">
                            {item.bedrooms} bed · {item.washrooms} bath ·{" "}
                            {item.furnished ? "Furnished" : "Unfurnished"}
                          </p>
                          <ul className="flex flex-wrap gap-2 text-[0.65rem] text-slate-400">
                            {item.highlights.map((highlight) => (
                              <li
                                key={highlight}
                                className="rounded-full border border-slate-800 px-2 py-0.5"
                              >
                                {highlight}
                              </li>
                            ))}
                          </ul>
                          <div className="flex items-center gap-2">
                            <a
                              className="rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-1 text-[0.7rem] text-emerald-200 transition hover:bg-emerald-400/20"
                              href={item.googleMapsUrl}
                              target="_blank"
                            >
                              Google Maps
                            </a>
                            <button
                              className="rounded-lg border border-slate-700 px-3 py-1 text-[0.7rem] text-slate-200 transition hover:border-emerald-400 hover:text-emerald-200"
                              onClick={() => handleTourBooking(item.id, selectedLead.id)}
                            >
                              Book Tour · 4pm
                            </button>
                          </div>
                        </div>
                      ))}
                      {leadMatches.length === 0 && (
                        <p className="rounded-lg border border-slate-800 bg-slate-900/70 p-4 text-center text-sm text-slate-400">
                          No exact matches. Consider stretching geography or negotiating landlord pricing.
                        </p>
                      )}
                    </div>
                  </div>
                  {tourBookings
                    .filter((booking) => booking.leadId === selectedLead.id)
                    .map((booking) => {
                      const unit = inventorySheet.find((item) => item.id === booking.inventoryId);
                      return (
                        <div
                          key={`${booking.leadId}-${booking.inventoryId}`}
                          className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 p-3 text-xs text-emerald-100"
                        >
                          <p className="font-semibold uppercase tracking-wide text-emerald-200">
                            Viewing Locked
                          </p>
                          <p>
                            {unit?.society} {unit?.sector} · {format(new Date(booking.scheduledFor), "dd MMM yyyy, h:mm a")}
                          </p>
                          <p className="text-emerald-300/70">Maps + vendor briefing auto-shared.</p>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/50 shadow-lg shadow-slate-950/60">
          <div className="border-b border-slate-800 px-6 py-4">
            <h2 className="text-lg font-semibold text-sky-300">Module 2 · The Lawyer (Transition)</h2>
            <p className="text-sm text-slate-400">
              Vision OCR, police compliance, and finance controls with CNIC enforcement.
            </p>
          </div>
          <div className="grid gap-8 px-6 py-6 md:grid-cols-2">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-300">
                  Vision OCR · CNIC Capture
                </h3>
                <select
                  value={selectedTenantId}
                  onChange={(event) => setSelectedTenantId(event.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs uppercase tracking-wide text-slate-300 outline-none focus:border-sky-400"
                >
                  {tenantProfiles.map((tenant) => (
                    <option key={tenant.id} value={tenant.id}>
                      {tenant.name} ({tenant.id})
                    </option>
                  ))}
                </select>
              </div>

              <textarea
                className="h-32 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 outline-none focus:border-sky-400"
                placeholder="Paste Vision OCR text or manual transcription..."
                value={idText}
                onChange={(event) => setIdText(event.target.value)}
              />
              <button
                onClick={handleVisionExtraction}
                className="rounded-lg bg-sky-400/90 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-sky-300"
              >
                Extract CNIC Metadata
              </button>
              {parsedTenant && (
                <div className="rounded-xl border border-sky-500/40 bg-sky-500/10 p-4 text-xs text-sky-100">
                  <p className="font-semibold uppercase tracking-wide">Extracted Fields</p>
                  <ul className="mt-2 space-y-1 text-slate-100">
                    <li>Name: {parsedTenant.name || "—"}</li>
                    <li>
                      CNIC: {parsedTenant.cnic || "—"}{" "}
                      {parsedTenant.cnic
                        ? isValidCnic(parsedTenant.cnic)
                          ? "✅ 13-digit verified"
                          : "❌ invalid format"
                        : ""}
                    </li>
                    <li>Expiry: {parsedTenant.expiry || "—"}</li>
                  </ul>
                  <p className="mt-3 text-[0.7rem] text-sky-200/70">
                    Keys remain withheld until CNIC verification + funds clearance (Punjab/Sindh Rented Premises Act).
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-6">
              <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 text-sm text-slate-200">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                  Police Portal · Tenant Registration (Form 8-A)
                </h3>
                {selectedTenant && selectedLease ? (
                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[0.75rem]">
                    <div>
                      <dt className="text-slate-500">Tenant Name</dt>
                      <dd>{selectedTenant.name}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">CNIC</dt>
                      <dd>{selectedTenant.cnic}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Lease Ref</dt>
                      <dd>{selectedLease.id}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Residence</dt>
                      <dd>{selectedLease.inventoryId}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Start Date</dt>
                      <dd>{selectedLease.startDate}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">End Date</dt>
                      <dd>{selectedLease.endDate}</dd>
                    </div>
                  </dl>
                ) : (
                  <p className="mt-3 text-slate-500">Select a tenant to auto-fill Form 8-A.</p>
                )}
                <p className="mt-4 rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-[0.7rem] text-slate-400">
                  Output packaged for upload to Punjab Police (PSRMS) or Sindh Police portals, including verified CNIC copy and signed tenancy agreement.
                </p>
              </div>

              {selectedLease && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 text-sm text-slate-200">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                    Finance Gate · Security + First Rent
                  </h3>
                  <div className="mt-3 flex flex-wrap gap-3 text-xs">
                    <button
                      onClick={() => toggleFinanceCheckpoint(selectedLease.id, "securityDeposit")}
                      className={`rounded-lg px-3 py-1 ${
                        financeStatuses[selectedLease.id]?.securityDeposit
                          ? "border border-emerald-400/60 bg-emerald-400/20 text-emerald-200"
                          : "border border-slate-700 text-slate-300"
                      }`}
                    >
                      Security Deposit {formatCurrency(selectedLease.securityDeposit)}
                    </button>
                    <button
                      onClick={() => toggleFinanceCheckpoint(selectedLease.id, "firstRent")}
                      className={`rounded-lg px-3 py-1 ${
                        financeStatuses[selectedLease.id]?.firstRent
                          ? "border border-emerald-400/60 bg-emerald-400/20 text-emerald-200"
                          : "border border-slate-700 text-slate-300"
                      }`}
                    >
                      First Month Rent {formatCurrency(selectedLease.monthlyRent)}
                    </button>
                  </div>
                  <div className="mt-4 rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-[0.75rem]">
                    <p className="font-semibold text-slate-200">Lockbox Status</p>
                    {cnicVerified[selectedTenantId] &&
                    financeStatuses[selectedLease.id]?.securityDeposit &&
                    financeStatuses[selectedLease.id]?.firstRent ? (
                      <p className="mt-2 text-emerald-200">
                        ✅ Release lockbox code:{" "}
                        {
                          inventorySheet.find((item) => item.id === selectedLease.inventoryId)?.lockboxCode
                        }
                      </p>
                    ) : (
                      <p className="mt-2 text-slate-400">
                        Keys withheld until CNIC, deposit, and first rent are cleared.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/50 shadow-lg shadow-slate-950/60">
          <div className="border-b border-slate-800 px-6 py-4">
            <h2 className="text-lg font-semibold text-amber-300">
              Module 3 · The Superintendent (Post-Lease Maintenance)
            </h2>
            <p className="text-sm text-slate-400">
              Video triage, self-fix guidance, and vendor dispatch logic.
            </p>
          </div>
          <div className="grid gap-6 px-6 py-6 md:grid-cols-2">
            <div className="space-y-4">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-300">
                Video Intake &amp; Classification
              </h3>
              <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 text-sm text-slate-200">
                <label className="flex flex-col gap-2 text-xs uppercase tracking-wide text-slate-400">
                  Fault Type
                  <select
                    value={triageIssue}
                    onChange={(event) =>
                      setTriageIssue(event.target.value as typeof triageIssue)
                    }
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 outline-none focus:border-amber-400"
                  >
                    <option value="UPS">UPS / Inverter</option>
                    <option value="Geyser">Geyser</option>
                    <option value="Water Motor">Water Motor</option>
                    <option value="Air Conditioner">AC</option>
                  </select>
                </label>
                <label className="mt-3 flex flex-col gap-2 text-xs uppercase tracking-wide text-slate-400">
                  Severity
                  <select
                    value={triageSeverity}
                    onChange={(event) =>
                      setTriageSeverity(event.target.value as typeof triageSeverity)
                    }
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 outline-none focus:border-amber-400"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                  </select>
                </label>
                <label className="mt-3 flex flex-col gap-2 text-xs uppercase tracking-wide text-slate-400">
                  Video Notes / Transcript
                  <textarea
                    value={videosNotes}
                    onChange={(event) => setVideosNotes(event.target.value)}
                    className="h-28 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 outline-none focus:border-amber-400"
                    placeholder="Describe tenant's video observations..."
                  />
                </label>
              </div>
            </div>
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-100">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                  Self-Fix Decisioning
                </h3>
                <p className="mt-2 text-[0.8rem] text-slate-300">
                  Priority: {maintenanceDispatch.insight.priority} · Likely Cause:{" "}
                  {maintenanceDispatch.insight.commonCause}
                </p>
                <ul className="mt-3 space-y-2 text-[0.8rem] text-slate-200">
                  {maintenanceDispatch.instructions.map((step, index) => (
                    <li key={step} className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2">
                      <span className="font-semibold text-amber-200">Step {index + 1}: </span>
                      {step}
                    </li>
                  ))}
                </ul>
                {videosNotes && (
                  <p className="mt-3 rounded-lg border border-amber-400/40 bg-amber-500/10 p-3 text-[0.75rem] text-amber-100/80">
                    Tenant Notes: {videosNotes}
                  </p>
                )}
                <p className="mt-4 text-[0.75rem] text-amber-200/80">
                  Dispatch is skipped if tenant confirms resolution after these steps. Ask for follow-up video proof.
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-100">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                  Vendor Escalation
                </h3>
                <p className="text-[0.8rem] text-slate-300">
                  {maintenanceDispatch.vendor.name} · {maintenanceDispatch.vendor.phone}
                </p>
                <p className="text-[0.75rem] text-slate-500">
                  SLA: {maintenanceDispatch.vendor.avgResponseTimeHours}h · Coverage:{" "}
                  {maintenanceDispatch.vendor.coverageAreas.join(", ")}
                </p>
                <p className="mt-2 rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-[0.75rem] text-slate-300">
                  Dispatch Trigger: {(triageSeverity === "High" || maintenanceDispatch.vendor.emergency) ? "Immediate" : "Post Self-Fix Confirmation Pending"}
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/50 shadow-lg shadow-slate-950/60">
          <div className="border-b border-slate-800 px-6 py-4">
            <h2 className="text-lg font-semibold text-rose-300">
              Module 4 · The Recovery Officer (Post-Lease Finance)
            </h2>
            <p className="text-sm text-slate-400">
              T-5 reminders, recovery cadences, and overseas owner visibility.
            </p>
          </div>
          <div className="grid gap-8 px-6 py-6 md:grid-cols-2">
            <div className="space-y-5">
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-200">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                  T-5 WhatsApp Reminders
                </h3>
                {whatsappReminders.length > 0 ? (
                  <ul className="mt-3 space-y-3">
                    {whatsappReminders.map((reminder) => (
                      <li key={reminder.leaseId} className="rounded-lg border border-rose-400/30 bg-rose-500/10 p-3">
                        <p className="font-semibold text-rose-200">{reminder.tenantName}</p>
                        <p className="mt-2 whitespace-pre-wrap text-[0.8rem] text-rose-100">
                          {reminder.message}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-sm text-slate-400">
                    No leases currently at T-5. Auto-scan runs daily at 09:00 PKT.
                  </p>
                )}
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-200">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                  Recovery Mode (Delinquent Accounts)
                </h3>
                <ul className="mt-3 space-y-3">
                  {delinquentLeases.map((lease) => {
                    const tenant = tenantProfiles.find((profile) => profile.leaseId === lease.id);
                    if (!tenant) return null;
                    const daysOverdue = Math.max(0, differenceInCalendarDays(new Date(), new Date(lease.nextRentDueOn)));
                    return (
                      <li key={lease.id} className="rounded-lg border border-rose-400/30 bg-rose-500/10 p-3">
                        <p className="font-semibold text-rose-200">
                          {tenant.name} · {lease.inventoryId}
                        </p>
                        <p className="text-[0.75rem] text-rose-100">
                          {daysOverdue} days overdue · Outstanding {formatCurrency(lease.monthlyRent)}
                        </p>
                        <div className="mt-2 rounded-lg border border-rose-400/50 bg-rose-500/20 p-2 text-[0.75rem] text-rose-50">
                          {craftRecoveryMessage({ tenantName: tenant.name, daysOverdue })}
                        </div>
                        {daysOverdue >= 10 && (
                          <div className="mt-3 rounded-lg border border-slate-700 bg-slate-900/60 p-2 text-[0.75rem] text-slate-200">
                            {craftGuarantorAlert({
                              guarantorName: tenant.guarantorName,
                              tenantName: tenant.name,
                              outstandingAmount: lease.monthlyRent,
                            })}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
            <div className="space-y-5">
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-200">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                  Overseas Monthly Unit Health Report
                </h3>
                <button
                  onClick={() => selectedLease && buildUnitHealthReport(selectedLease)}
                  className="rounded-lg border border-rose-400/60 bg-rose-500/20 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-rose-200 transition hover:bg-rose-500/30"
                >
                  Generate Report for {selectedLease?.inventoryId ?? "—"}
                </button>
                {generatedReport && (
                  <pre className="mt-3 whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-[0.75rem] text-slate-200">
                    {generatedReport}
                  </pre>
                )}
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-200">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                  Conversation Sentiment Monitor
                </h3>
                <textarea
                  className="mt-3 h-32 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 outline-none focus:border-rose-400"
                  placeholder="Paste last WhatsApp/email transcript..."
                  value={conversationLog}
                  onChange={(event) => setConversationLog(event.target.value)}
                />
                {conversationLog && (
                  <p
                    className={`mt-3 rounded-lg border px-3 py-2 text-[0.75rem] ${
                      legalEscalationFlag
                        ? "border-rose-400/60 bg-rose-500/20 text-rose-100"
                        : "border-emerald-400/60 bg-emerald-500/20 text-emerald-100"
                    }`}
                  >
                    {legalEscalationFlag
                      ? "⚠️ Escalate to Human Manager — potential legal/sentiment risk detected."
                      : "✅ Sentiment stable. Continue automated cadence."}
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/50 shadow-lg shadow-slate-950/60">
          <div className="border-b border-slate-800 px-6 py-4">
            <h2 className="text-lg font-semibold text-violet-300">
              Module 5 · The Strategist (Retention &amp; Renewals)
            </h2>
            <p className="text-sm text-slate-400">
              Legal rent uplifts, renewal negotiation prep, and human intervention signals.
            </p>
          </div>
          <div className="grid gap-8 px-6 py-6 lg:grid-cols-2">
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-200">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                  Renewal Radar (≤ 90 Days)
                </h3>
                <ul className="mt-3 space-y-3">
                  {renewalCandidates.map((lease) => {
                    const tenant = tenantProfiles.find((profile) => profile.leaseId === lease.id);
                    if (!tenant) return null;
                    const upliftedRent = rentWithLegalIncrease(lease.monthlyRent);
                    const daysLeft = daysUntil(lease.endDate);
                    return (
                      <li key={lease.id} className="rounded-lg border border-violet-400/30 bg-violet-500/10 p-3">
                        <p className="font-semibold text-violet-200">
                          {tenant.name} · {lease.inventoryId}
                        </p>
                        <p className="text-[0.75rem] text-violet-100">
                          {daysLeft} days to expiry · Current Rent {formatCurrency(lease.monthlyRent)}
                        </p>
                        <p className="mt-2 rounded-lg border border-violet-400/40 bg-violet-500/20 p-2 text-[0.75rem] text-violet-50">
                          Proposed Rent (10% legal uplift): {formatCurrency(upliftedRent)}
                        </p>
                        <p className="mt-2 text-[0.75rem] text-slate-200">
                          Negotiation Cue: Offer maintenance credit for early renewal signing; align with RERA/local act cap.
                        </p>
                      </li>
                    );
                  })}
                  {renewalCandidates.length === 0 && (
                    <p className="text-sm text-slate-400">
                      No leases within 90-day renewal window. Scheduler monitors daily.
                    </p>
                  )}
                </ul>
              </div>
            </div>
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-200">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                  Handoff Alerts · Human Manager
                </h3>
                <p className="mt-2 text-[0.8rem] text-slate-300">
                  High-risk keywords or aggressive sentiment triggers immediate Legal review.
                </p>
                <ul className="mt-3 space-y-2 text-[0.8rem] text-slate-200">
                  <li>• Legal threats from tenants/owners</li>
                  <li>• Aggressive tone in WhatsApp/email</li>
                  <li>• Repeated payment defaults within 90 days</li>
                </ul>
                <p className="mt-3 rounded-lg border border-violet-400/40 bg-violet-500/20 p-3 text-[0.75rem] text-violet-50">
                  Detection Status:{" "}
                  {legalEscalationFlag
                    ? "⚠️ Handoff required — escalate to LegalAI & Human Manager."
                    : "✅ No escalation flags. Continue automation."}
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
