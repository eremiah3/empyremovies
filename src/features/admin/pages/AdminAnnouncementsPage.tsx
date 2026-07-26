import { useState, useEffect, useCallback } from 'react';
import { useAuthStore } from '@/features/auth/store/authStore';
import { Input } from '@/shared/components/Input';
import { Button } from '@/shared/components/Button';
import { GlassModal } from '@/shared/components/GlassModal';
import { Skeleton } from '@/shared/components/Skeleton';
import * as announcementService from '@/features/announcements/services/announcementService';
import type { AnnouncementInput } from '@/features/announcements/services/announcementService';
import type { AnnouncementDocument } from '@/shared/types/common';

const PRIORITIES: AnnouncementDocument['priority'][] = ['low', 'normal', 'high'];
const AUDIENCES: AnnouncementDocument['targetAudience'][] = ['all', 'free', 'premium'];

const PRIORITY_STYLES: Record<AnnouncementDocument['priority'], string> = {
  high: 'bg-red-500/20 text-red-400',
  normal: 'bg-accent/20 text-accent-light',
  low: 'bg-glass-surface text-text-secondary',
};

function toDateInputValue(date: Date): string {
  return date.toISOString().slice(0, 10);
}

const emptyForm = () => ({
  title: '',
  content: '',
  bannerUrl: '',
  priority: 'normal' as AnnouncementDocument['priority'],
  targetAudience: 'all' as AnnouncementDocument['targetAudience'],
  active: true,
  startsAt: toDateInputValue(new Date()),
  expiresAt: '',
});

export default function AdminAnnouncementsPage() {
  const currentUser = useAuthStore((state) => state.user);
  const [announcements, setAnnouncements] = useState<AnnouncementDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm());
  const [formError, setFormError] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  const fetchAnnouncements = useCallback(async () => {
    try {
      setLoading(true);
      const data = await announcementService.getAllAnnouncements();
      setAnnouncements(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load announcements');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAnnouncements();
  }, [fetchAnnouncements]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm());
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (a: AnnouncementDocument) => {
    setEditingId(a.id);
    setForm({
      title: a.title,
      content: a.content,
      bannerUrl: a.bannerUrl ?? '',
      priority: a.priority,
      targetAudience: a.targetAudience,
      active: a.active,
      startsAt: toDateInputValue(a.startsAt.toDate()),
      expiresAt: a.expiresAt ? toDateInputValue(a.expiresAt.toDate()) : '',
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!currentUser) return;
    if (!form.title.trim() || !form.content.trim()) {
      setFormError('Title and content are required');
      return;
    }

    const payload: AnnouncementInput = {
      title: form.title.trim(),
      content: form.content.trim(),
      bannerUrl: form.bannerUrl.trim() || null,
      priority: form.priority,
      targetAudience: form.targetAudience,
      active: form.active,
      startsAt: new Date(form.startsAt),
      expiresAt: form.expiresAt ? new Date(form.expiresAt) : null,
    };

    setActionLoading(true);
    setFormError('');
    try {
      if (editingId) {
        await announcementService.updateAnnouncement(editingId, payload);
      } else {
        await announcementService.createAnnouncement(payload, currentUser.uid);
      }
      await fetchAnnouncements();
      setModalOpen(false);
    } catch {
      setFormError('Failed to save announcement. Please try again.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    setActionLoading(true);
    try {
      await announcementService.deleteAnnouncement(id);
      await fetchAnnouncements();
    } catch {
      setError('Failed to delete announcement');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex items-center justify-between mb-6 flex-wrap gap-4">
        <div>
          <h1 className="text-display-md font-display font-semibold text-text-primary">Announcements</h1>
          <p className="text-body-sm text-text-muted mt-1">
            {announcements.length} announcement{announcements.length !== 1 ? 's' : ''}
          </p>
        </div>
        <Button variant="primary" onClick={openCreate}>
          New Announcement
        </Button>
      </div>

      {error && (
        <div className="p-4 rounded-glass bg-red-500/10 border border-red-500/30 text-body-sm text-red-400 mb-6">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-glass" />
          ))}
        </div>
      ) : announcements.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-body text-text-muted">No announcements yet</p>
        </div>
      ) : (
        <div className="space-y-3">
          {announcements.map((a) => (
            <div
              key={a.id}
              className="rounded-glass-lg border border-glass-border bg-glass-base p-4 flex items-start justify-between gap-4 flex-wrap"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <p className="font-medium text-text-primary">{a.title}</p>
                  <span className={`px-2 py-0.5 rounded text-body-xs font-medium capitalize ${PRIORITY_STYLES[a.priority]}`}>
                    {a.priority}
                  </span>
                  <span className="px-2 py-0.5 rounded text-body-xs font-medium bg-glass-surface text-text-secondary capitalize">
                    {a.targetAudience}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-body-xs font-medium ${
                      a.active ? 'bg-success/20 text-success' : 'bg-glass-surface text-text-secondary'
                    }`}
                  >
                    {a.active ? 'Active' : 'Inactive'}
                  </span>
                </div>
                <p className="text-body-sm text-text-secondary truncate">{a.content}</p>
                <p className="text-body-xs text-text-muted mt-1">
                  {a.startsAt.toDate().toLocaleDateString()}
                  {a.expiresAt ? ` – ${a.expiresAt.toDate().toLocaleDateString()}` : ' – no end date'}
                </p>
              </div>
              <div className="flex gap-2 flex-shrink-0">
                <Button variant="secondary" size="sm" onClick={() => openEdit(a)}>
                  Edit
                </Button>
                <Button variant="danger" size="sm" onClick={() => handleDelete(a.id)} isLoading={actionLoading}>
                  Delete
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      <GlassModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Announcement' : 'New Announcement'}
        size="md"
      >
        <div className="space-y-4">
          <Input
            label="Title"
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            placeholder="e.g. New Season Available"
          />

          <div>
            <p className="block text-body-sm font-medium text-text-secondary mb-1.5">Content</p>
            <textarea
              value={form.content}
              onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))}
              placeholder="What do you want users to see?"
              rows={3}
              className="w-full px-4 py-2.5 bg-glass-surface backdrop-blur-glass border border-glass-border rounded-glass text-text-primary placeholder:text-text-muted transition-all duration-fast ease-glass focus:outline-none focus:ring-2 focus:ring-accent/50 focus:border-accent resize-none"
            />
          </div>

          <Input
            label="Banner Image URL (optional)"
            value={form.bannerUrl}
            onChange={(e) => setForm((f) => ({ ...f, bannerUrl: e.target.value }))}
            placeholder="https://..."
          />

          <div className="grid grid-cols-2 gap-3">
            <div>
              <p className="block text-body-sm font-medium text-text-secondary mb-1.5">Priority</p>
              <div className="flex gap-2">
                {PRIORITIES.map((p) => (
                  <Button
                    key={p}
                    variant={form.priority === p ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={() => setForm((f) => ({ ...f, priority: p }))}
                  >
                    {p.charAt(0).toUpperCase() + p.slice(1)}
                  </Button>
                ))}
              </div>
            </div>
            <div>
              <p className="block text-body-sm font-medium text-text-secondary mb-1.5">Audience</p>
              <div className="flex gap-2">
                {AUDIENCES.map((aud) => (
                  <Button
                    key={aud}
                    variant={form.targetAudience === aud ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={() => setForm((f) => ({ ...f, targetAudience: aud }))}
                  >
                    {aud.charAt(0).toUpperCase() + aud.slice(1)}
                  </Button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Starts On"
              type="date"
              value={form.startsAt}
              onChange={(e) => setForm((f) => ({ ...f, startsAt: e.target.value }))}
            />
            <Input
              label="Expires On (optional)"
              type="date"
              value={form.expiresAt}
              onChange={(e) => setForm((f) => ({ ...f, expiresAt: e.target.value }))}
            />
          </div>

          <label className="flex items-center gap-2 text-body-sm text-text-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={form.active}
              onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))}
              className="w-4 h-4 rounded accent-accent"
            />
            Active (visible to the target audience)
          </label>

          {formError && <p className="text-body-sm text-red-400">{formError}</p>}

          <Button fullWidth onClick={handleSave} isLoading={actionLoading}>
            {editingId ? 'Save Changes' : 'Create Announcement'}
          </Button>
        </div>
      </GlassModal>
    </div>
  );
}
