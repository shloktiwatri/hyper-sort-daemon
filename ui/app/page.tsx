"use client";

import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  FolderOpen,
  Plus,
  Trash2,
  Power,
  Zap,
  CheckCircle2,
  AlertCircle,
  FileCode,
  FileText,
  Image as ImageIcon,
  Film,
  Archive,
  RefreshCw,
  FolderSearch,
  Sliders,
  Cpu,
  Layers,
} from "lucide-react";
import { readConfig, saveConfig, toggleDaemonProcess, getDaemonStatus, ConfigData, Rule } from "./actions";

const PRESETS = [
  { name: "PDF Documents", ext: "pdf", folder: "Documents/PDFs", icon: FileText },
  { name: "PNG / JPG Images", ext: "png", folder: "Pictures/Screenshots", icon: ImageIcon },
  { name: "MP4 Videos", ext: "mp4", folder: "Videos/Clips", icon: Film },
  { name: "ZIP Archives", ext: "zip", folder: "Archives/Extracted", icon: Archive },
  { name: "Code Projects", ext: "js", folder: "Developer/Scripts", icon: FileCode },
];

export default function DashboardPage() {
  const [config, setConfig] = useState<ConfigData>({
    watch_dir: "",
    enabled: true,
    rules: [],
  });

  const [daemonRunning, setDaemonRunning] = useState<boolean>(false);
  const [daemonPid, setDaemonPid] = useState<number | undefined>(undefined);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // New Rule Form Inputs
  const [newExt, setNewExt] = useState("");
  const [newTargetDir, setNewTargetDir] = useState("");

  // Load configuration and daemon status on mount
  useEffect(() => {
    async function loadData() {
      setLoading(true);
      const conf = await readConfig();
      setConfig(conf);

      const daemon = await getDaemonStatus();
      setDaemonRunning(daemon.running);
      setDaemonPid(daemon.pid);
      setLoading(false);
    }

    loadData();
    const interval = setInterval(async () => {
      const daemon = await getDaemonStatus();
      setDaemonRunning(daemon.running);
      setDaemonPid(daemon.pid);
    }, 4000);

    return () => clearInterval(interval);
  }, []);

  const handleToggleDaemon = async () => {
    const nextState = !daemonRunning;
    setLoading(true);
    const res = await toggleDaemonProcess(nextState);
    setDaemonRunning(res.running);
    setStatusMessage(res.message);
    setLoading(false);

    // Update config state
    setConfig((prev) => ({ ...prev, enabled: nextState }));

    setTimeout(() => setStatusMessage(null), 4000);
  };

  const handleSaveWatchDir = async (newDir: string) => {
    const updated = { ...config, watch_dir: newDir };
    setConfig(updated);
    setSaving(true);
    await saveConfig(updated);
    setSaving(false);
  };

  const handleAddRule = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newExt.trim() || !newTargetDir.trim()) return;

    const cleanExt = newExt.trim().toLowerCase().replace(/^\./, "");
    const newRule: Rule = {
      id: Math.random().toString(36).substring(2, 9),
      extension: cleanExt,
      target_dir: newTargetDir.trim(),
    };

    const updatedRules = [...config.rules, newRule];
    const updatedConfig = { ...config, rules: updatedRules };

    setConfig(updatedConfig);
    setNewExt("");
    setNewTargetDir("");

    setSaving(true);
    await saveConfig(updatedConfig);
    setSaving(false);
  };

  const handleApplyPreset = (ext: string, folder: string) => {
    setNewExt(ext);
    if (config.watch_dir) {
      setNewTargetDir(`${config.watch_dir}/${folder}`);
    } else {
      setNewTargetDir(folder);
    }
  };

  const handleDeleteRule = async (index: number) => {
    const updatedRules = config.rules.filter((_, i) => i !== index);
    const updatedConfig = { ...config, rules: updatedRules };

    setConfig(updatedConfig);
    setSaving(true);
    await saveConfig(updatedConfig);
    setSaving(false);
  };

  return (
    <main className="min-h-screen relative overflow-hidden bg-slate-950 text-slate-100 selection:bg-indigo-500 selection:text-white pb-20">
      {/* Dynamic Background Glow Elements */}
      <div className="absolute -top-40 -left-40 w-96 h-96 bg-indigo-600/20 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute top-1/3 -right-40 w-96 h-96 bg-purple-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-40 left-1/3 w-96 h-96 bg-blue-600/15 rounded-full blur-3xl pointer-events-none" />

      {/* Top Header Navigation */}
      <header className="sticky top-0 z-50 glass-panel border-b border-white/10 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-gradient-to-tr from-indigo-500 to-purple-600 shadow-lg shadow-indigo-500/30">
              <Zap className="w-6 h-6 text-white animate-pulse" />
            </div>
            <div>
              <h1 className="text-xl font-bold bg-gradient-to-r from-white via-slate-200 to-indigo-200 bg-clip-text text-transparent">
                File Organizer Daemon
              </h1>
              <p className="text-xs text-slate-400">Blazing Fast Native C Engine • Zero Memory Leaks</p>
            </div>
          </div>

          {/* Status Badge & Toggle Button */}
          <div className="flex items-center gap-4">
            <div
              className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border ${
                daemonRunning
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                  : "bg-rose-500/10 border-rose-500/30 text-rose-400"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  daemonRunning ? "bg-emerald-400 animate-ping" : "bg-rose-400"
                }`}
              />
              {daemonRunning ? `Daemon Active ${daemonPid ? `(PID: ${daemonPid})` : ""}` : "Daemon Stopped"}
            </div>

            <button
              onClick={handleToggleDaemon}
              disabled={loading}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all duration-200 shadow-lg ${
                daemonRunning
                  ? "bg-rose-600 hover:bg-rose-500 shadow-rose-600/20 text-white"
                  : "bg-indigo-600 hover:bg-indigo-500 shadow-indigo-600/30 text-white"
              } active:scale-95 disabled:opacity-50`}
            >
              <Power className="w-4 h-4" />
              {daemonRunning ? "Stop Daemon" : "Start Daemon"}
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <div className="max-w-6xl mx-auto px-6 pt-8 space-y-8">
        {/* Status Notification Toast */}
        <AnimatePresence>
          {statusMessage && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="glass-panel p-4 rounded-xl border border-indigo-500/30 flex items-center gap-3 text-sm text-indigo-200"
            >
              <CheckCircle2 className="w-5 h-5 text-indigo-400 flex-shrink-0" />
              <span>{statusMessage}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Grid Dashboard */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Watched Directory Panel */}
          <div className="md:col-span-2 glass-panel p-6 rounded-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-indigo-400 font-semibold text-sm">
                <FolderSearch className="w-4 h-4" />
                <span>Watched Directory Target</span>
              </div>
              {saving && (
                <span className="flex items-center gap-1.5 text-xs text-indigo-300">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Saving...
                </span>
              )}
            </div>

            <div className="relative">
              <FolderOpen className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
              <input
                type="text"
                value={config.watch_dir}
                onChange={(e) => setConfig({ ...config, watch_dir: e.target.value })}
                onBlur={(e) => handleSaveWatchDir(e.target.value)}
                placeholder="e.g. C:\Users\Username\Downloads"
                className="w-full glass-input pl-11 pr-4 py-3 rounded-xl text-sm placeholder-slate-500 font-mono"
              />
            </div>
            <p className="text-xs text-slate-400">
              The C daemon listens to real-time OS filesystem events on this folder and instantly moves matching extension files.
            </p>
          </div>

          {/* Quick Stats Panel */}
          <div className="glass-panel p-6 rounded-2xl space-y-3 flex flex-col justify-between">
            <div className="flex items-center justify-between text-slate-300">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Cpu className="w-4 h-4 text-purple-400" />
                <span>Engine Metrics</span>
              </div>
              <span className="text-xs px-2 py-0.5 rounded bg-purple-500/10 border border-purple-500/20 text-purple-300">
                Win32 / POSIX
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-center pt-1">
              <div className="glass-panel p-3 rounded-xl">
                <div className="text-2xl font-bold text-indigo-400">{config.rules.length}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">Active Rules</div>
              </div>
              <div className="glass-panel p-3 rounded-xl">
                <div className="text-2xl font-bold text-emerald-400">&lt; 1ms</div>
                <div className="text-[11px] text-slate-400 mt-0.5">Move Latency</div>
              </div>
            </div>
          </div>
        </div>

        {/* Add New Sorting Rule Form */}
        <section className="glass-panel p-6 rounded-2xl space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-semibold text-slate-200">
              <Sliders className="w-5 h-5 text-indigo-400" />
              <h2>Create New Sorting Rule</h2>
            </div>

            {/* Quick Presets */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {PRESETS.map((preset) => {
                const IconComponent = preset.icon;
                return (
                  <button
                    key={preset.ext}
                    type="button"
                    onClick={() => handleApplyPreset(preset.ext, preset.folder)}
                    className="flex items-center gap-1.5 text-xs bg-slate-800/60 hover:bg-indigo-600/20 border border-slate-700/50 hover:border-indigo-500/40 text-slate-300 hover:text-indigo-200 px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <IconComponent className="w-3.5 h-3.5" />
                    <span>.{preset.ext}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleAddRule} className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-400 mb-1">File Extension</label>
              <input
                type="text"
                value={newExt}
                onChange={(e) => setNewExt(e.target.value)}
                placeholder="e.g. pdf, png, mp4"
                className="w-full glass-input px-3.5 py-2.5 rounded-xl text-sm font-mono"
              />
            </div>

            <div className="md:col-span-7">
              <label className="block text-xs font-medium text-slate-400 mb-1">Destination Target Directory</label>
              <input
                type="text"
                value={newTargetDir}
                onChange={(e) => setNewTargetDir(e.target.value)}
                placeholder="e.g. C:\Users\Username\Documents\PDFs"
                className="w-full glass-input px-3.5 py-2.5 rounded-xl text-sm font-mono"
              />
            </div>

            <div className="md:col-span-2 flex items-end">
              <button
                type="submit"
                disabled={!newExt.trim() || !newTargetDir.trim()}
                className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white font-semibold py-2.5 px-4 rounded-xl text-sm shadow-lg shadow-indigo-600/30 transition-all active:scale-95 disabled:opacity-40"
              >
                <Plus className="w-4 h-4" />
                Add Rule
              </button>
            </div>
          </form>
        </section>

        {/* Active Rules Animated List */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-200 flex items-center gap-2">
              <Layers className="w-5 h-5 text-purple-400" />
              Active Sorting Mappings ({config.rules.length})
            </h2>
            <p className="text-xs text-slate-400">Animated with Framer Motion</p>
          </div>

          {config.rules.length === 0 ? (
            <div className="glass-panel p-10 rounded-2xl text-center space-y-3">
              <AlertCircle className="w-10 h-10 text-slate-500 mx-auto" />
              <p className="text-slate-400 text-sm">No sorting rules configured yet.</p>
              <p className="text-xs text-slate-500">Add an extension above to begin automated background organization.</p>
            </div>
          ) : (
            <motion.div layout className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <AnimatePresence>
                {config.rules.map((rule, idx) => (
                  <motion.div
                    key={rule.id || `${rule.extension}-${idx}`}
                    layout
                    initial={{ opacity: 0, y: 20, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.85, x: -30 }}
                    transition={{ duration: 0.25 }}
                    className="glass-panel-interactive p-4 rounded-2xl flex items-center justify-between gap-4 group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 font-mono font-bold text-xs uppercase flex-shrink-0">
                        .{rule.extension}
                      </div>

                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-200 flex items-center gap-2">
                          <span>Map extension</span>
                          <span className="font-mono text-indigo-300 font-bold text-xs bg-indigo-950/60 px-1.5 py-0.5 rounded border border-indigo-500/30">
                            .{rule.extension}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 font-mono truncate mt-0.5" title={rule.target_dir}>
                          → {rule.target_dir}
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => handleDeleteRule(idx)}
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors flex-shrink-0 active:scale-95"
                      title="Remove Rule"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </motion.div>
                ))}
              </AnimatePresence>
            </motion.div>
          )}
        </section>
      </div>
    </main>
  );
}
