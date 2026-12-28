"use client";

import { useEffect, useState } from "react";
import { uploadToYoutube, type YoutubePrivacy } from "@/lib/youtubeUpload";
import type { YoutubeMeta } from "@/lib/youtubeMeta";
import { useConfirm } from "@/components/ui/DialogProvider";

type Channel = { configured: boolean; connected: boolean; channelTitle?: string };

export default function YoutubePublisher() {
  const confirm = useConfirm();
  const [channel, setChannel] = useState<Channel>();
  const [file, setFile] = useState<File>();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [privacy, setPrivacy] = useState<YoutubePrivacy>("private");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [url, setUrl] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.has("youtube")) {
      setNotice(params.get("youtube") === "connected" ? "Canal conectado." : params.get("detail") || "Conexión cancelada.");
    }
    fetch("/api/youtube/connection").then(async response => {
      if (!response.ok) throw new Error();
      setChannel(await response.json());
    }).catch(() => setNotice("No se pudo consultar la conexión con YouTube."));
  }, []);

  async function generateMetadata() {
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch("/api/youtube/metadata", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: description, title }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      const meta: YoutubeMeta = data;
      setTitle(meta.title); setDescription(meta.description); setTags(meta.tags.join(", "));
    } catch (e) { setNotice(e instanceof Error ? e.message : "No se pudieron generar los metadatos."); }
    finally { setBusy(false); }
  }

  async function publish() {
    if (!file || !title.trim() || !channel?.connected) return;
    if (!await confirm({ title: "¿Subir el video a YouTube?", description: "El video se marcará como contenido hecho con IA.", confirmLabel: "Subir" })) return;
    setBusy(true); setUrl(""); setNotice("Subiendo video…");
    try {
      const meta = { title: title.trim(), description, tags: tags.split(",").map(tag => tag.trim()).filter(Boolean) };
      const result = await uploadToYoutube(file, meta, privacy, ratio => setNotice("Subiendo " + Math.round(ratio * 100) + "%"));
      setUrl(result.url); setNotice("Video subido.");
    } catch (e) { setNotice(e instanceof Error ? e.message : "No se pudo subir el video."); }
    finally { setBusy(false); }
  }

  return <section className="calPanel">
    <h2>Publicar en YouTube</h2>
    {channel?.connected ? <p>Canal conectado: {channel.channelTitle}</p>
      : channel?.configured ? <a className="uiBtn uiBtnSecondary" href="/api/auth/youtube/start">Conectar canal</a>
      : channel && <p>Falta configurar el acceso de Google.</p>}
    <fieldset disabled={busy}>
      <label className="field">Video terminado<input type="file" accept="video/*" onChange={e => { setFile(e.target.files?.[0]); setUrl(""); }} /></label>
      <label className="field">Título<input value={title} maxLength={100} onChange={e => setTitle(e.target.value)} /></label>
      <label className="field">Descripción o texto del video<textarea value={description} onChange={e => setDescription(e.target.value)} /></label>
      <button className="uiBtn uiBtnSecondary" disabled={!description.trim()} onClick={generateMetadata}>Sugerir título, descripción y etiquetas</button>
      <label className="field">Etiquetas separadas por comas<input value={tags} onChange={e => setTags(e.target.value)} /></label>
      <label className="field">Visibilidad<select value={privacy} onChange={e => setPrivacy(e.target.value as YoutubePrivacy)}>
        <option value="private">Privado</option><option value="unlisted">No listado</option><option value="public">Público</option>
      </select></label>
      <button className="uiBtn uiBtnPrimary" disabled={!file || !title.trim() || !channel?.connected} onClick={publish}>Subir a YouTube</button>
    </fieldset>
    {notice && <p role="status">{notice}</p>}
    {url && <a href={url} target="_blank" rel="noreferrer">Ver en YouTube</a>}
  </section>;
}
