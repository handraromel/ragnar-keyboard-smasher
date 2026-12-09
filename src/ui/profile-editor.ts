import { reportError } from '../core/errors';
import { AVATAR_DECODE_MESSAGE, checkAvatarFile, decodeImage } from '../profile/image-import';
import type { ProfileStore } from '../profile/profile-store';
import type { AvatarCropper } from './avatar-cropper';
import { byId } from './dom';

/**
 * The photo-picking flow shared by the menu's camera badge and Settings' "Choose photo…":
 * file picker → validate (size, MIME) → decode → cropper → store. One owner, so there is one
 * place for the §9 messages. A newer pick wins (last-wins token); an error keeps the current
 * picture. `onMessage(null)` clears the message.
 */
export class ProfileEditor {
  readonly #input = byId('photo-input', HTMLInputElement);
  readonly #store: ProfileStore;
  readonly #cropper: Pick<AvatarCropper, 'open'>;
  readonly #onMessage: (message: string | null) => void;
  readonly #onSaved: () => void;
  #token = 0;

  constructor(
    store: ProfileStore,
    cropper: Pick<AvatarCropper, 'open'>,
    onMessage: (message: string | null) => void,
    onSaved: () => void,
  ) {
    this.#store = store;
    this.#cropper = cropper;
    this.#onMessage = onMessage;
    this.#onSaved = onSaved;
    this.#input.addEventListener('change', () => {
      const file = this.#input.files?.[0];
      this.#input.value = ''; // the same file can be picked again
      if (file !== undefined) void this.handle(file);
    });
  }

  /** Opens the native picker. Must run inside a click (user gesture). */
  choose(): void {
    this.#input.click();
  }

  async handle(file: File): Promise<void> {
    const token = ++this.#token;
    this.#onMessage(null);
    const rejected = checkAvatarFile(file);
    if (rejected !== null) {
      this.#onMessage(rejected);
      return;
    }
    let bitmap: ImageBitmap;
    try {
      bitmap = await decodeImage(file);
    } catch (err) {
      reportError(err); // not a real image: inline message, keep the current picture (§9)
      if (token === this.#token) this.#onMessage(AVATAR_DECODE_MESSAGE);
      return;
    }
    try {
      if (token !== this.#token) return;
      const blob = await this.#cropper.open(bitmap);
      if (blob === null || token !== this.#token) return;
      await this.#store.save(blob);
      this.#onSaved();
    } catch (err) {
      reportError(err);
      this.#onMessage(AVATAR_DECODE_MESSAGE);
    } finally {
      bitmap.close();
    }
  }

  async useDefault(): Promise<void> {
    ++this.#token;
    this.#onMessage(null);
    await this.#store.useDefault();
    this.#onSaved();
  }
}
