import { Component, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

interface StickyNote {
  id: number;
  title: string;
  content: string;
  color: 'yellow' | 'purple' | 'blue';
  updatedAt: string;
  reminder?: string; // local date/time: YYYY-MM-DDTHH:mm
}

@Component({
  selector: 'app-notes',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './notes.html',
  styleUrl: './notes.css',
})
export class Notes implements OnDestroy {
  searchText = '';
  selectedNote: StickyNote | null = null;
  reminderPanelOpen = false;
  reminderDate = '2026-11-20';
  reminderTime = '21:30';
  alarmVisible = false;
  alarmTitle = '';
  alarmDateLabel = '';
  alarmTimeLabel = '';
  alarmMessage = '';

  notes: StickyNote[] = this.loadNotes();
  private timers = new Map<number, ReturnType<typeof setTimeout>>();
  private firedReminderIds = new Set<number>();

  constructor() {
    this.selectedNote = this.notes[0] ?? null;
    this.notes.forEach((note) => this.scheduleReminder(note));
    if (this.selectedNote?.reminder) this.syncReminderFields(this.selectedNote);
  }

  get filteredNotes(): StickyNote[] {
    const query = this.searchText.trim().toLocaleLowerCase('pt-BR');
    if (!query) return this.notes;
    return this.notes.filter((note) =>
      `${note.title} ${note.content}`.toLocaleLowerCase('pt-BR').includes(query),
    );
  }

  newNote(): void {
    const note: StickyNote = {
      id: Date.now(),
      title: 'Nova nota',
      content: '',
      color: 'yellow',
      updatedAt: this.dateLabel(new Date()),
    };
    this.notes.unshift(note);
    this.selectedNote = note;
    this.reminderPanelOpen = false;
    this.persistNotes();
  }

  openNote(note: StickyNote): void {
    this.selectedNote = note;
    this.reminderPanelOpen = false;
    this.syncReminderFields(note);
  }

  closeNote(): void {
    this.selectedNote = null;
    this.reminderPanelOpen = false;
  }

  saveNote(): void {
    if (!this.selectedNote) return;
    this.selectedNote.updatedAt = this.dateLabel(new Date());
    this.persistNotes();
  }

  deleteNote(): void {
    if (!this.selectedNote) return;
    const id = this.selectedNote.id;
    const timer = this.timers.get(id);
    if (timer) clearTimeout(timer);
    this.timers.delete(id);
    this.notes = this.notes.filter((note) => note.id !== id);
    this.selectedNote = this.notes[0] ?? null;
    this.reminderPanelOpen = false;
    this.persistNotes();
  }

  toggleReminderPanel(): void {
    if (!this.selectedNote) return;
    if (this.selectedNote.reminder) this.syncReminderFields(this.selectedNote);
    this.reminderPanelOpen = !this.reminderPanelOpen;
  }

  async saveReminder(): Promise<void> {
    if (!this.selectedNote) return;
    const localDateTime = `${this.reminderDate}T${this.reminderTime}`;
    const target = this.parseLocalDateTime(localDateTime);
    if (!target || target.getTime() <= Date.now()) {
      alert('Escolha uma data e horário futuros.');
      return;
    }

    if ('Notification' in window && Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {
        // O lembrete visual dentro do BetterNotes ainda pode funcionar sem permissão de notificação.
      }
    }

    this.selectedNote.reminder = localDateTime;
    this.firedReminderIds.delete(this.selectedNote.id);
    this.persistNotes();
    this.scheduleReminder(this.selectedNote);
    this.reminderPanelOpen = false;
  }


  clearReminder(): void {
    if (!this.selectedNote) return;
    this.selectedNote.reminder = undefined;
    const timer = this.timers.get(this.selectedNote.id);
    if (timer) clearTimeout(timer);
    this.timers.delete(this.selectedNote.id);
    this.persistNotes();
    this.reminderPanelOpen = false;
  }


  reminderText(note: StickyNote): string {
    if (!note.reminder) return note.updatedAt;
    const date = this.parseLocalDateTime(note.reminder);
    return date ? `${this.dateLabel(date)} · ${this.timeLabel(date)}` : note.updatedAt;
  }

  private syncReminderFields(note: StickyNote): void {
    if (!note.reminder) return;
    const [date, time] = note.reminder.split('T');
    this.reminderDate = date;
    this.reminderTime = time ?? '21:30';
  }


  private scheduleReminder(note: StickyNote): void {
    const existing = this.timers.get(note.id);
    if (existing) clearTimeout(existing);
    this.timers.delete(note.id);
    if (!note.reminder || this.firedReminderIds.has(note.id)) return;

    const date = this.parseLocalDateTime(note.reminder);
    if (!date) return;
    const delay = date.getTime() - Date.now();
    if (delay <= 0) return;

    // setTimeout has a maximum delay; re-check in chunks for distant reminders.
    const chunk = Math.min(delay, 2_147_000_000);
    const timer = setTimeout(() => {
      this.timers.delete(note.id);
      if (date.getTime() > Date.now()) {
        this.scheduleReminder(note);
      } else {
        this.fireReminder(note);
      }
    }, chunk);
    this.timers.set(note.id, timer);
  }


  private fireReminder(note: StickyNote): void {
    if (this.firedReminderIds.has(note.id)) return;
    this.firedReminderIds.add(note.id);
    const date = this.parseLocalDateTime(note.reminder ?? '');
    this.alarmTitle = note.title || 'Lembrete';
    this.alarmDateLabel = date ? this.dateLabel(date) : '';
    this.alarmTimeLabel = date ? this.timeLabel(date) : '';
    this.alarmMessage = note.content || 'Não se esqueça desta anotação!';
    this.alarmVisible = true;

    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(note.title || 'Lembrete BetterNotes', {
        body: note.content || 'Você tem uma anotação agendada.',
      });
    }
  }


  dismissAlarm(): void {
    this.alarmVisible = false;
  }


  private loadNotes(): StickyNote[] {
    try {
      const saved = localStorage.getItem('betternotes_notes');
      if (saved) return JSON.parse(saved) as StickyNote[];
    } catch {
      // Se o armazenamento local estiver indisponível, inicia com notas de exemplo.
    }

    return [
      {
        id: 202611202130,
        title: 'Entrega do sprint 2',
        content: 'Não se esqueça de entregar o sprint 2 até às 21:30!',
        color: 'yellow',
        updatedAt: '20/11/2026',
        reminder: '2026-11-20T21:30',
      },
      {
        id: 2,
        title: 'Ideias para o BetterNotes',
        content: 'Anotar funcionalidades e melhorias para o projeto.',
        color: 'purple',
        updatedAt: '20/11/2026',
      },
      {
        id: 3,
        title: 'Estudar Angular',
        content: 'Revisar componentes, rotas e formulários.',
        color: 'blue',
        updatedAt: '19/11/2026',
      },
    ];
  }


  private persistNotes(): void {
    try {
      localStorage.setItem('betternotes_notes', JSON.stringify(this.notes));
    } catch {
      // A tela continua utilizável durante a sessão, mesmo sem persistência local.
    }
  }


  private parseLocalDateTime(value: string): Date | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
    if (!match) return null;
    const [, year, month, day, hour, minute] = match;
    return new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute));
  }

  private dateLabel(date: Date): string {
    return date.toLocaleDateString('pt-BR');
  }

  private timeLabel(date: Date): string {
    return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  ngOnDestroy(): void {
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers.clear();
  }
}
