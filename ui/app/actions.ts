"use server";

import fs from "fs";
import path from "path";
import os from "os";
import { spawn, exec } from "child_process";

export interface Rule {
  id?: string;
  extension: string;
  target_dir: string;
}

export interface ConfigData {
  watch_dir: string;
  enabled: boolean;
  rules: Rule[];
}

function getConfigFilePath(): string {
  if (process.platform === "win32") {
    const appdata = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    const dir = path.join(appdata, "organizer");
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, "config.json");
  } else {
    const dir = path.join(os.homedir(), ".config", "organizer");
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, "config.json");
  }
}

function getDefaultConfig(): ConfigData {
  const home = os.homedir();
  const downloads = path.join(home, "Downloads");
  const organized = path.join(downloads, "Organized");

  return {
    watch_dir: downloads,
    enabled: true,
    rules: [
      { extension: "pdf", target_dir: path.join(organized, "PDFs") },
      { extension: "png", target_dir: path.join(organized, "Images") },
      { extension: "jpg", target_dir: path.join(organized, "Images") },
      { extension: "zip", target_dir: path.join(organized, "Archives") },
      { extension: "exe", target_dir: path.join(organized, "Executables") },
    ],
  };
}

export async function readConfig(): Promise<ConfigData> {
  try {
    const configPath = getConfigFilePath();
    if (!fs.existsSync(configPath)) {
      const def = getDefaultConfig();
      fs.writeFileSync(configPath, JSON.stringify(def, null, 2), "utf8");
      return def;
    }
    const content = fs.readFileSync(configPath, "utf8");
    const data = JSON.parse(content);

    return {
      watch_dir: data.watch_dir || getDefaultConfig().watch_dir,
      enabled: typeof data.enabled === "boolean" ? data.enabled : true,
      rules: Array.isArray(data.rules) ? data.rules : [],
    };
  } catch (error) {
    console.error("Error reading config file:", error);
    return getDefaultConfig();
  }
}

export async function saveConfig(config: ConfigData): Promise<{ success: boolean; error?: string }> {
  try {
    const configPath = getConfigFilePath();
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), "utf8");
    return { success: true };
  } catch (error: any) {
    console.error("Error saving config file:", error);
    return { success: false, error: error.message || "Failed to write config" };
  }
}

// Track background daemon PID file
function getPidFilePath(): string {
  const tmpDir = os.tmpdir();
  return path.join(tmpDir, "organizer-daemon.pid");
}

export async function getDaemonStatus(): Promise<{ running: boolean; pid?: number }> {
  const pidFile = getPidFilePath();
  if (fs.existsSync(pidFile)) {
    try {
      const pidStr = fs.readFileSync(pidFile, "utf8").trim();
      const pid = parseInt(pidStr, 10);
      if (!isNaN(pid) && pid > 0) {
        // Check if process is running
        const isRunning = await new Promise<boolean>((resolve) => {
          if (process.platform === "win32") {
            exec(`tasklist /FI "PID eq ${pid}"`, (err, stdout) => {
              resolve(!err && stdout.includes(pidStr));
            });
          } else {
            try {
              process.kill(pid, 0);
              resolve(true);
            } catch {
              resolve(false);
            }
          }
        });

        if (isRunning) return { running: true, pid };
      }
    } catch (e) {
      console.error("PID check error:", e);
    }
  }

  // Also check by process name search
  return new Promise((resolve) => {
    const procName = process.platform === "win32" ? "organizer-daemon.exe" : "organizer-daemon";
    if (process.platform === "win32") {
      exec(`tasklist /FI "IMAGENAME eq ${procName}"`, (err, stdout) => {
        const isRunning = !err && stdout.includes(procName);
        resolve({ running: isRunning });
      });
    } else {
      exec(`pgrep -f ${procName}`, (err, stdout) => {
        const isRunning = !err && stdout.trim().length > 0;
        resolve({ running: isRunning });
      });
    }
  });
}

export async function toggleDaemonProcess(enable: boolean): Promise<{ success: boolean; running: boolean; message: string }> {
  const procName = process.platform === "win32" ? "organizer-daemon.exe" : "organizer-daemon";
  const pidFile = getPidFilePath();

  // First update config file enabled state
  const currentConfig = await readConfig();
  currentConfig.enabled = enable;
  await saveConfig(currentConfig);

  if (!enable) {
    // Kill the daemon process
    return new Promise((resolve) => {
      if (process.platform === "win32") {
        exec(`taskkill /F /IM ${procName}`, () => {
          if (fs.existsSync(pidFile)) fs.unlinkSync(pidFile);
          resolve({ success: true, running: false, message: "C Daemon stopped successfully." });
        });
      } else {
        exec(`pkill -f ${procName}`, () => {
          if (fs.existsSync(pidFile)) fs.unlinkSync(pidFile);
          resolve({ success: true, running: false, message: "C Daemon stopped successfully." });
        });
      }
    });
  } else {
    // Start the C daemon binary
    const daemonDir = path.resolve(process.cwd(), "..", "daemon");
    const binaryPath = path.join(daemonDir, procName);

    if (!fs.existsSync(binaryPath)) {
      return {
        success: false,
        running: false,
        message: `Daemon binary not found at '${binaryPath}'. Please run 'start.bat' or build the C code using Makefile.`,
      };
    }

    try {
      const child = spawn(binaryPath, [], {
        cwd: daemonDir,
        detached: true,
        stdio: "ignore",
      });

      if (child.pid) {
        fs.writeFileSync(pidFile, child.pid.toString(), "utf8");
        child.unref();
        return { success: true, running: true, message: `C Daemon started in background (PID ${child.pid}).` };
      }
      return { success: false, running: false, message: "Failed to obtain PID for spawned daemon process." };
    } catch (err: any) {
      return { success: false, running: false, message: `Failed to launch daemon process: ${err.message}` };
    }
  }
}
