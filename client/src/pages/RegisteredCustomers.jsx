import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  ArrowLeft,
  Download,
  FileSpreadsheet,
  FileText,
  Mail,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react";
import api from "../services/api";

const RegisteredCustomers = () => {
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [phoneFilter, setPhoneFilter] = useState("ALL");

  const loadCustomers = async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/manager/customers");
      setCustomers(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load registered customers.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCustomers();
  }, []);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (phoneFilter === "WITH_PHONE" && !String(c.phone || "").trim()) return false;
      if (phoneFilter === "VERIFIED_EMAIL" && !c.emailVerified) return false;
      if (!q) return true;
      return (
        String(c.username || "").toLowerCase().includes(q) ||
        String(c.email || "").toLowerCase().includes(q) ||
        String(c.phone || "").toLowerCase().includes(q)
      );
    });
  }, [customers, search, phoneFilter]);

  const handleExportExcel = () => {
    const rows = filteredCustomers.map((c, idx) => ({
      "S.No": idx + 1,
      "Customer Name": c.username || "",
      "Mobile Number": c.phone || "Not Provided",
      "Email ID": c.email || "",
      "Auth Method": String(c.authProvider || "local").toUpperCase(),
      "Email Verified": c.emailVerified ? "Yes" : "No",
      "Registered On": c.createdAt ? new Date(c.createdAt).toLocaleDateString("en-IN") : "",
    }));

    const worksheet = XLSX.utils.json_to_sheet(rows);
    worksheet["!cols"] = [
      { wch: 6 },
      { wch: 24 },
      { wch: 18 },
      { wch: 32 },
      { wch: 14 },
      { wch: 14 },
      { wch: 16 },
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Registered Customers");
    const dateStamp = new Date().toISOString().split("T")[0];
    XLSX.writeFile(workbook, `imovies-registered-customers-${dateStamp}.xlsx`);
  };

  const handleExportPdf = () => {
    const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
    doc.setFontSize(16);
    doc.text("iMovies Pro — Registered Customers Directory", 40, 42);
    doc.setFontSize(10);
    doc.setTextColor(100);
    doc.text(
      `Generated: ${new Date().toLocaleString("en-IN")} | Total Customers: ${filteredCustomers.length}`,
      40,
      60
    );

    autoTable(doc, {
      startY: 76,
      head: [["#", "Customer Name", "Mobile Number", "Email ID", "Joined"]],
      body: filteredCustomers.map((c, idx) => [
        idx + 1,
        c.username || "",
        c.phone || "Not Provided",
        c.email || "",
        c.createdAt ? new Date(c.createdAt).toLocaleDateString("en-IN") : "",
      ]),
      styles: { fontSize: 9, cellPadding: 6 },
      headStyles: { fillColor: [15, 118, 110], textColor: 255, fontStyle: "bold" },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });

    const dateStamp = new Date().toISOString().split("T")[0];
    doc.save(`imovies-registered-customers-${dateStamp}.pdf`);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            to="/admin"
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Admin Studio
          </Link>
          <h1 className="flex items-center gap-2.5 text-2xl font-black text-white">
            <Users className="h-6 w-6 text-teal-400" />
            Registered <span className="text-teal-400">Customers</span>
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Directory of registered customer names, mobile numbers, and email IDs with Excel &amp; PDF export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={filteredCustomers.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-600/20 px-4 py-2.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-600 hover:text-white disabled:opacity-40"
          >
            <FileSpreadsheet className="h-4 w-4" /> Export Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={filteredCustomers.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-600/20 px-4 py-2.5 text-xs font-bold text-rose-300 transition hover:bg-rose-600 hover:text-white disabled:opacity-40"
          >
            <FileText className="h-4 w-4" /> Export PDF (.pdf)
          </button>
        </div>
      </div>

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-[#111827] p-4">
        <div className="relative min-w-[240px] flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, mobile number, or email..."
            className="w-full rounded-xl border border-slate-700 bg-slate-900/90 py-2 pl-9 pr-3 text-xs text-white outline-none focus:border-red-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: "ALL", label: `All (${customers.length})` },
            { id: "WITH_PHONE", label: "With Mobile" },
            { id: "VERIFIED_EMAIL", label: "Verified Email" },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setPhoneFilter(f.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                phoneFilter === f.id
                  ? "bg-red-600 text-white"
                  : "border border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
              }`}
            >
              {f.label}
            </button>
          ))}
          <button
            type="button"
            onClick={loadCustomers}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs font-semibold text-red-300">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-3xl border border-slate-800 bg-[#111827] shadow-xl">
        {loading ? (
          <div className="p-12 text-center text-sm text-slate-400">Loading customers...</div>
        ) : filteredCustomers.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-400">
            No registered customers match your search.
          </div>
        ) : (
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-900/90 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3.5">#</th>
                <th className="px-4 py-3.5">Customer Name</th>
                <th className="px-4 py-3.5">Mobile Number</th>
                <th className="px-4 py-3.5">Email ID</th>
                <th className="px-4 py-3.5">Account / Verification</th>
                <th className="px-4 py-3.5">Registered</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filteredCustomers.map((c, idx) => (
                <tr key={c._id} className="transition hover:bg-slate-800/40">
                  <td className="px-4 py-3 font-mono text-slate-500">{idx + 1}</td>
                  <td className="px-4 py-3 font-bold text-white">{c.username}</td>
                  <td className="px-4 py-3 text-slate-200">
                    {c.phone ? (
                      <span className="inline-flex items-center gap-1.5 font-mono">
                        <Phone className="h-3.5 w-3.5 text-emerald-400" />
                        {c.phone}
                      </span>
                    ) : (
                      <span className="text-slate-500">Not provided</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-200">
                    <span className="inline-flex items-center gap-1.5">
                      <Mail className="h-3.5 w-3.5 text-sky-400" />
                      {c.email}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-300">
                        {c.authProvider || "local"}
                      </span>
                      {c.emailVerified && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                          <ShieldCheck className="h-3 w-3" /> Verified
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-400">
                    {c.createdAt ? new Date(c.createdAt).toLocaleDateString("en-IN") : "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {!loading && filteredCustomers.length > 0 && (
        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-500">
          <Download className="h-3.5 w-3.5" /> Showing {filteredCustomers.length} customer record(s).
          Exports respect your active search and filter.
        </p>
      )}
    </div>
  );
};

export default RegisteredCustomers;
