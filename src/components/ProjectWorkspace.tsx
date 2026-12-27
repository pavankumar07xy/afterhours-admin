"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";

type Milestone = {
  id: string;
  title: string;
  description: string;
  status: string;
  position: number;
};

type Deliverable = {
  id: string;
  file_name: string;
  storage_path: string;
};

const statuses = ["upcoming", "in_progress", "completed"];

export default function ProjectWorkspace({
  projectId,
}: {
  projectId: string;
}) {
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [files, setFiles] = useState<Deliverable[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const [m, f] = await Promise.all([
      supabase
        .from("project_milestones")
        .select("id,title,description,status,position")
        .eq("project_id", projectId)
        .order("position"),
      supabase
        .from("project_deliverables")
        .select("id,file_name,storage_path")
        .eq("project_id", projectId)
        .order("created_at", { ascending: false }),
    ]);

    if (m.error || f.error) {
      setError(m.error?.message || f.error?.message || "Load failed");
      return;
    }

    setMilestones(m.data ?? []);
    setFiles(f.data ?? []);
  }, [projectId]);

  useEffect(() => {
    // Synchronize this workspace with its remote Supabase records on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function addMilestone(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (title.trim().length < 2) {
      setError("Enter a milestone title with at least 2 characters.");
      return;
    }

    setBusy(true);
    setError("");

    const { error } = await supabase
      .from("project_milestones")
      .insert({
        project_id: projectId,
        title: title.trim(),
        description: description.trim(),
        position:
          milestones.length > 0
            ? Math.max(...milestones.map((m) => m.position)) + 1
            : 1,
      });

    setBusy(false);

    if (error) {
      setError(error.message);
      return;
    }

    setTitle("");
    setDescription("");
    await load();
  }

  async function updateStatus(id: string, status: string) {
    if (busy || !statuses.includes(status)) return;
    setBusy(true);
    setError("");

    const { error } = await supabase
      .from("project_milestones")
      .update({ status })
      .eq("id", id)
      .eq("project_id", projectId);

    if (error) setError(error.message);
    else await load();
    setBusy(false);
  }

  async function uploadFile() {
    if (!selectedFile || busy) return;

    if (selectedFile.size > 10 * 1024 * 1024) {
      setError("Maximum file size is 10 MB.");
      return;
    }

    setBusy(true);
    setError("");

    try {
    const safeName = selectedFile.name.replace(
      /[^a-zA-Z0-9._-]/g,
      "_"
    );

    const path = `${projectId}/${crypto.randomUUID()}-${safeName}`;

    const upload = await supabase.storage
      .from("project-deliverables")
      .upload(path, selectedFile, {
        contentType: selectedFile.type || "application/octet-stream",
        upsert: false,
      });

    if (upload.error) {
      setError(upload.error.message);
      setBusy(false);
      return;
    }

    const insert = await supabase
      .from("project_deliverables")
      .insert({
        project_id: projectId,
        file_name: selectedFile.name,
        storage_path: path,
      });

    if (insert.error) {
      const cleanup = await supabase.storage
        .from("project-deliverables")
        .remove([path]);

      setError(insert.error.message + (cleanup.error
        ? ` Upload cleanup failed: ${cleanup.error.message}. Storage path: ${path}`
        : ""));
    } else {
      setSelectedFile(null);
      if (fileInput.current) fileInput.current.value = "";

      await load();
    }

    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  async function removeFile(file: Deliverable) {
    if (busy) return;
    if (!window.confirm(`Remove ${file.file_name}?`)) return;

    setBusy(true);
    setError("");

    try {
    const removed = await supabase.storage
      .from("project-deliverables")
      .remove([file.storage_path]);

    if (removed.error) {
      setError(removed.error.message);
      return;
    }

    const { error } = await supabase
      .from("project_deliverables")
      .delete()
      .eq("id", file.id)
      .eq("project_id", projectId);

    if (error) setError(`File removed from storage, but its listing could not be deleted: ${error.message}. Retry Remove to clear it.`);
    await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Removal failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-5 space-y-6 border-t border-[#383838] pt-5">
      <div>
        <h4 className="mb-4 font-bold">Project Milestones</h4>

        <div className="space-y-3">
          {milestones.map((m) => (
            <div
              key={m.id}
              className="rounded-xl bg-[#161616] p-4"
            >
              <p className="font-semibold">{m.title}</p>
              <p className="mt-1 text-xs text-[#aaa]">
                {m.description}
              </p>

              <select
                aria-label={`Status for ${m.title}`}
                disabled={busy}
                className="field mt-3"
                value={m.status}
                onChange={(e) =>
                  void updateStatus(m.id, e.target.value)
                }
              >
                {statuses.map((status) => (
                  <option key={status} value={status}>
                    {status.replace(/_/g, " ")}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>

        <form onSubmit={addMilestone} className="mt-4 space-y-3">
          <input
            aria-label="Milestone title"
            className="field"
            placeholder="Milestone title"
            value={title}
            maxLength={150}
            onChange={(e) => setTitle(e.target.value)}
            required
          />

          <textarea
            aria-label="Milestone description"
            className="field"
            placeholder="Milestone description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />

          <button className="primary-button" disabled={busy}>
            ADD MILESTONE
          </button>
        </form>
      </div>

      <div>
        <h4 className="mb-4 font-bold">Deliverables</h4>

        {files.map((file) => (
          <div
            key={file.id}
            className="flex items-center justify-between gap-3 border-b border-[#333] py-3"
          >
            <span className="min-w-0 break-all text-sm">
              {file.file_name}
            </span>

            <button
              type="button"
              disabled={busy}
              className="text-xs text-[#ff8198]"
              onClick={() => void removeFile(file)}
            >
              REMOVE
            </button>
          </div>
        ))}

        <input
          ref={fileInput}
          aria-label="Select deliverable (maximum 10 MB)"
          disabled={busy}
          id={`file-${projectId}`}
          type="file"
          className="mt-5 block w-full text-sm"
          onChange={(e) =>
            setSelectedFile(e.target.files?.[0] ?? null)
          }
        />

        <button
          type="button"
          className="primary-button mt-4"
          onClick={() => void uploadFile()}
          disabled={!selectedFile || busy}
        >
          {busy ? "WORKING..." : "UPLOAD DELIVERABLE"}
        </button>
      </div>

      {error && (
        <p role="alert" className="text-sm text-[#ff8198]">
          {error}
        </p>
      )}
    </div>
  );
}
