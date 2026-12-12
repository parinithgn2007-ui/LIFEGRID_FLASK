import React, { useEffect, useState } from 'react';
import { ClipboardList, Package, Send, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { MediaUploadControl } from '../components/MediaUploadControl';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { IncidentSeverity } from '../types/lifegrid';

export const CoordinationPage: React.FC = () => {
  const {
    user,
    apiConfig,
    volunteers,
    incidents,
    supplyHubs,
    resourceRequests,
    assignVolunteerToIncident,
    allocateHubSupply,
    createResourceRequest,
    reviewResourceRequest,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'volunteers' | 'supplies' | 'requests'>('volunteers');
  const [selectedIncidentByVol, setSelectedIncidentByVol] = useState<
    Record<string, string>
  >({});
  const [allocHubId, setAllocHubId] = useState(supplyHubs[0]?.id || '');
  const [allocSku, setAllocSku] = useState(supplyHubs[0]?.items[0]?.sku || '');
  const [allocQty, setAllocQty] = useState('100');
  const [allocDistrict, setAllocDistrict] = useState('Kodagu');

  const [reqSku, setReqSku] = useState('WATER-20L');
  const [reqItemName, setReqItemName] = useState('20L Potable Water Canisters');
  const [reqQty, setReqQty] = useState('50');
  const [reqDistrict, setReqDistrict] = useState(user?.district || 'Bengaluru Urban');
  const [reqUrgency, setReqUrgency] = useState<IncidentSeverity>('high');
  const [reqNotes, setReqNotes] = useState('');

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorFeedback, setErrorFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (supplyHubs.length > 0 && !supplyHubs.some((h) => h.id === allocHubId)) {
      setAllocHubId(supplyHubs[0].id);
      if (supplyHubs[0].items[0]) {
        setAllocSku(supplyHubs[0].items[0].sku);
      }
    }
  }, [supplyHubs, allocHubId]);

  const openIncidents = incidents.filter((i) => i.status !== 'resolved');
  const selectedHub = supplyHubs.find((h) => h.id === allocHubId) || supplyHubs[0];
  const isAdmin = user?.role === 'admin' || apiConfig.mode === 'demo';

  const handleAssign = async (volunteerId: string) => {
    const incId = selectedIncidentByVol[volunteerId] || openIncidents[0]?.id;
    if (!incId) return;
    setErrorFeedback(null);
    setFeedback(null);
    setBusy(true);
    try {
      await assignVolunteerToIncident(volunteerId, incId);
      const vol = volunteers.find((v) => v.id === volunteerId);
      const inc = incidents.find((i) => i.id === incId);
      setFeedback(
        `Assigned ${vol?.fullName || 'Unit'} (${vol?.callSign}) to ${inc?.referenceCode}.`
      );
    } catch (err) {
      setErrorFeedback(
        err instanceof Error ? err.message : 'Failed to assign volunteer unit.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAllocate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedHub) return;
    setErrorFeedback(null);
    setFeedback(null);
    const qty = Math.max(1, Number(allocQty) || 1);
    const skuToUse = allocSku || selectedHub.items[0]?.sku;
    if (!skuToUse) return;
    setBusy(true);
    try {
      await allocateHubSupply(selectedHub.id, skuToUse, qty, allocDistrict);
      setFeedback(
        `Allocated ${qty} units (${skuToUse}) from ${selectedHub.name} to ${allocDistrict}.`
      );
    } catch (err) {
      setErrorFeedback(
        err instanceof Error ? err.message : 'Failed to allocate depot stock.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorFeedback(null);
    setFeedback(null);
    setBusy(true);
    try {
      await createResourceRequest({
        sku: reqSku.trim() || 'WATER-20L',
        itemName: reqItemName.trim() || 'Relief Supplies',
        quantityRequested: Math.max(1, Number(reqQty) || 1),
        targetDistrict: reqDistrict,
        urgency: reqUrgency,
        notes: reqNotes.trim() || undefined,
      });
      setReqNotes('');
      setFeedback(`Submitted resource request for ${reqDistrict}.`);
    } catch (err) {
      setErrorFeedback(
        err instanceof Error ? err.message : 'Failed to submit resource request.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReviewRequest = async (
    requestId: string,
    status: 'approved' | 'fulfilled' | 'rejected'
  ) => {
    setErrorFeedback(null);
    setFeedback(null);
    setBusy(true);
    try {
      await reviewResourceRequest(requestId, {
        status,
        hubId: status === 'fulfilled' ? selectedHub?.id : undefined,
      });
      setFeedback(`Resource request marked ${status}.`);
    } catch (err) {
      setErrorFeedback(
        err instanceof Error ? err.message : 'Failed to update resource request.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <WorkspaceShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-navy-950">
              Volunteer & Resource Coordination
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Manage credentialed field responders and regional relief depot inventory.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setActiveTab('volunteers')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'volunteers'
                  ? 'bg-white text-navy-950 shadow-sm'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              Volunteer Roster ({volunteers.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('supplies')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'supplies'
                  ? 'bg-white text-navy-950 shadow-sm'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              <Package className="w-3.5 h-3.5" aria-hidden="true" />
              Supply Depots ({supplyHubs.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('requests')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'requests'
                  ? 'bg-white text-navy-950 shadow-sm'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" aria-hidden="true" />
              Resource Requests ({resourceRequests.length})
            </button>
          </div>
        </div>

        {errorFeedback && (
          <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-xs font-medium text-red-800 flex items-center justify-between gap-3">
            <span>{errorFeedback}</span>
            <button
              type="button"
              onClick={() => setErrorFeedback(null)}
              className="text-red-700 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {feedback && (
          <div className="bg-teal-50 border border-teal-200 rounded-xl px-4 py-3 text-xs font-medium text-teal-900 flex items-center justify-between gap-3">
            <span>{feedback}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-teal-700 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {activeTab === 'volunteers' ? (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Responder & Call Sign</th>
                    <th className="py-3 px-4">District</th>
                    <th className="py-3 px-4">Verified Skills</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Assign to Open Incident</th>
                    <th className="py-3 px-4 text-right">Dispatch</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {volunteers.map((vol) => (
                    <tr key={vol.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-navy-950 text-sm">
                          {vol.fullName}
                        </p>
                        <p className="font-mono text-[11px] text-teal-700 mt-0.5">
                          {vol.callSign} · {vol.verifiedCredential}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 whitespace-nowrap">
                        {vol.district}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 max-w-xs">
                        {vol.skills.join(' · ')}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            vol.availability === 'available'
                              ? 'text-emerald-700'
                              : vol.availability === 'on_mission'
                              ? 'text-amber-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {vol.availability === 'available'
                            ? 'Available'
                            : vol.availability === 'on_mission'
                            ? 'On Mission'
                            : 'Off Duty'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <select
                          aria-label={`Select incident for ${vol.fullName}`}
                          value={
                            selectedIncidentByVol[vol.id] || openIncidents[0]?.id || ''
                          }
                          onChange={(e) =>
                            setSelectedIncidentByVol((prev) => ({
                              ...prev,
                              [vol.id]: e.target.value,
                            }))
                          }
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white max-w-[220px]"
                        >
                          {openIncidents.map((inc) => (
                            <option key={inc.id} value={inc.id}>
                              {inc.referenceCode} ({inc.district})
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => void handleAssign(vol.id)}
                          disabled={busy || openIncidents.length === 0 || !isAdmin}
                          title={!isAdmin ? 'Admin approval required for dispatch' : undefined}
                          className="px-3 py-1.5 text-xs font-semibold bg-navy-900 text-white rounded-md hover:bg-navy-800 disabled:opacity-50 whitespace-nowrap"
                        >
                          {isAdmin ? 'Assign Unit' : 'Admin Only'}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {volunteers.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 px-4 text-center text-slate-500">
                        No registered volunteer units found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ) : activeTab === 'supplies' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 space-y-4">
              {supplyHubs.map((hub) => (
                <section
                  key={hub.id}
                  className="bg-white border border-slate-200 rounded-xl p-5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                      <h2 className="font-display text-base font-bold text-navy-950">
                        {hub.name}
                      </h2>
                      <p className="text-xs text-slate-500">
                        {hub.address} · Coordinator: {hub.coordinatorName} ({hub.contactPhone})
                      </p>
                    </div>
                    <span
                      className={`text-xs font-semibold ${
                        hub.readinessStatus === 'critical_deficit'
                          ? 'text-red-700'
                          : hub.readinessStatus === 'low_stock'
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {hub.readinessStatus === 'critical_deficit'
                        ? 'Critical Deficit'
                        : hub.readinessStatus === 'low_stock'
                        ? 'Low Stock'
                        : 'Nominal'}
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {hub.items.map((item) => {
                      const belowMin = item.quantityAvailable < item.minimumThreshold;
                      return (
                        <div
                          key={item.sku}
                          className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 text-xs"
                        >
                          <div>
                            <p className="font-semibold text-navy-950">{item.name}</p>
                            <p className="font-mono text-[11px] text-slate-500 mt-0.5">
                              {item.sku} · Min threshold: {item.minimumThreshold}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p
                              className={`font-mono font-bold text-sm tabular-nums ${
                                belowMin ? 'text-red-700' : 'text-navy-950'
                              }`}
                            >
                              {item.quantityAvailable}
                            </p>
                            <p className="text-[11px] text-slate-500">{item.unit}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>

            {/* Supply Transfer Form */}
            <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5">
              <h2 className="font-display text-base font-bold text-navy-950 pb-3 border-b border-slate-100">
                Allocate & Dispatch Stock
              </h2>
              <form onSubmit={handleAllocate} className="mt-4 space-y-4 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Source Depot
                  </label>
                  <select
                    value={allocHubId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setAllocHubId(nextId);
                      const nextHub = supplyHubs.find((h) => h.id === nextId);
                      if (nextHub?.items[0]) setAllocSku(nextHub.items[0].sku);
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {supplyHubs.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Supply Item
                  </label>
                  <select
                    value={allocSku}
                    onChange={(e) => setAllocSku(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {selectedHub?.items.map((item) => (
                      <option key={item.sku} value={item.sku}>
                        {item.name} ({item.quantityAvailable} avail.)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Quantity
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={allocQty}
                      onChange={(e) => setAllocQty(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Target District
                    </label>
                    <select
                      value={allocDistrict}
                      onChange={(e) => setAllocDistrict(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Kodagu">Kodagu</option>
                      <option value="Dakshina Kannada">Dakshina Kannada</option>
                      <option value="Mysuru">Mysuru</option>
                      <option value="Bengaluru Urban">Bengaluru Urban</option>
                    </select>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy || !selectedHub || !isAdmin}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800 disabled:opacity-50 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  {isAdmin ? 'Authorize Supply Dispatch' : 'Admin Approval Required'}
                </button>
              </form>

              {isAdmin && selectedHub && apiConfig.mode === 'live_flask' && (
                <div className="mt-5 pt-4 border-t border-slate-100 space-y-2">
                  <p className="text-xs font-semibold text-navy-900">
                    Depot Inspection Photo (<span className="font-mono">resources/</span>)
                  </p>
                  <MediaUploadControl
                    apiConfig={apiConfig}
                    category="resources"
                    entityType="resource"
                    entityId={selectedHub.id}
                    uploadLabel="Upload Depot Photo"
                    onUploaded={(asset) =>
                      setFeedback(
                        `Uploaded depot verification image (${asset.originalFilename}) for ${selectedHub.name}.`
                      )
                    }
                  />
                </div>
              )}
            </aside>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
              {resourceRequests.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No resource requests submitted yet. Use the form to submit a relief supply request.
                </div>
              ) : (
                resourceRequests.map((req) => (
                  <div
                    key={req.id}
                    className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-teal-700">{req.sku}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-navy-950">{req.targetDistrict}</span>
                        <span aria-hidden="true">·</span>
                        <span className="uppercase font-semibold text-slate-500">{req.status}</span>
                      </div>
                      <p className="text-sm font-bold text-navy-950">
                        {req.quantityRequested}x {req.itemName}
                      </p>
                      {req.notes && <p className="text-slate-600">{req.notes}</p>}
                    </div>
                    {isAdmin && req.status === 'pending' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReviewRequest(req.id, 'approved')}
                          className="px-3 py-1.5 font-semibold bg-teal-700 text-white rounded-md hover:bg-teal-800 disabled:opacity-50"
                        >
                          Approve
                        </button>
                        {selectedHub && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleReviewRequest(req.id, 'fulfilled')}
                            className="px-3 py-1.5 font-semibold bg-navy-900 text-white rounded-md hover:bg-navy-800 disabled:opacity-50"
                          >
                            Fulfill
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReviewRequest(req.id, 'rejected')}
                          className="px-3 py-1.5 font-semibold border border-red-200 text-red-700 rounded-md hover:bg-red-50 disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </section>

            <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
              <h2 className="font-display text-base font-bold text-navy-950 pb-3 border-b border-slate-100">
                Submit Resource Request
              </h2>
              <form onSubmit={handleCreateRequest} className="mt-4 space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">SKU</label>
                    <input
                      type="text"
                      value={reqSku}
                      onChange={(e) => setReqSku(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Quantity</label>
                    <input
                      type="number"
                      min={1}
                      value={reqQty}
                      onChange={(e) => setReqQty(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Item Name</label>
                  <input
                    type="text"
                    value={reqItemName}
                    onChange={(e) => setReqItemName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">District</label>
                    <select
                      value={reqDistrict}
                      onChange={(e) => setReqDistrict(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Bengaluru Urban">Bengaluru Urban</option>
                      <option value="Kodagu">Kodagu</option>
                      <option value="Dakshina Kannada">Dakshina Kannada</option>
                      <option value="Mysuru">Mysuru</option>
                      <option value="Hassan">Hassan</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Urgency</label>
                    <select
                      value={reqUrgency}
                      onChange={(e) => setReqUrgency(e.target.value as IncidentSeverity)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="critical">Critical</option>
                      <option value="high">High</option>
                      <option value="moderate">Moderate</option>
                      <option value="low">Low</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Notes</label>
                  <textarea
                    rows={2}
                    value={reqNotes}
                    onChange={(e) => setReqNotes(e.target.value)}
                    placeholder="Shelter or ward delivery details..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 font-semibold bg-navy-900 text-white rounded-lg hover:bg-navy-800 disabled:opacity-50"
                >
                  Submit Resource Request
                </button>
              </form>
            </aside>
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
};
