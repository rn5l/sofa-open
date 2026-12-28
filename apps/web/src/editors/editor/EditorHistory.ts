import type { CourseDefinition } from '@golf2/golf-core';

const MAX_UNDO_STEPS = 35;

/**
 * Memory-bounded undo/redo history that excludes the heavy heightmap raster
 * from snapshots and tracks dirty state reliably against the last saved state.
 */
export class EditorHistory {
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private currentSnapshot = '';
  private savedSnapshot = '';
  private readonly savedByCourse = new Map<string, string>();

  public static serialize(course: CourseDefinition): string {
    return JSON.stringify({ ...course, heightmap: undefined });
  }

  public initCourse(course: CourseDefinition): void {
    const cached = this.savedByCourse.get(course.id);
    const snap = cached ?? EditorHistory.serialize(course);
    this.currentSnapshot = snap;
    this.savedSnapshot = snap;
    this.savedByCourse.set(course.id, snap);
    this.undoStack = [];
    this.redoStack = [];
  }

  public getSavedForCourse(courseId: string): string | undefined {
    return this.savedByCourse.get(courseId);
  }

  public commit(course: CourseDefinition): boolean {
    const next = EditorHistory.serialize(course);
    if (next === this.currentSnapshot) return false;
    this.undoStack.push(this.currentSnapshot);
    if (this.undoStack.length > MAX_UNDO_STEPS) {
      this.undoStack.shift();
    }
    this.redoStack = [];
    this.currentSnapshot = next;
    return true;
  }

  public undo(): string | null {
    const prev = this.undoStack.pop();
    if (!prev) return null;
    this.redoStack.push(this.currentSnapshot);
    this.currentSnapshot = prev;
    return prev;
  }

  public redo(): string | null {
    const next = this.redoStack.pop();
    if (!next) return null;
    this.undoStack.push(this.currentSnapshot);
    this.currentSnapshot = next;
    return next;
  }

  public markSaved(courseId: string, snapshot = this.currentSnapshot): void {
    this.savedSnapshot = snapshot;
    this.savedByCourse.set(courseId, snapshot);
  }

  public getCurrentSnapshot(): string {
    return this.currentSnapshot;
  }

  public canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  public canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  public isDirty(): boolean {
    return this.currentSnapshot !== this.savedSnapshot;
  }

  public getUndoCount(): number {
    return this.undoStack.length;
  }
}
