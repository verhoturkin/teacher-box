import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Observable } from 'rxjs';
import { TextbooksApi, firstPage } from '@features/textbooks/parts';
import { FileOpener, isShowable } from '@shared/files/file-opener';
import { HomeworkApi } from '../data-access/homework-api';
import { Attachment, BoundTextbook } from '../data-access/homework.models';
import { boundTextbookFilename } from '../ui/textbook-list';

export { firstPage };

/**
 * Teacher: opens the materials of an assignment by their names — a bound PDF in the built-in viewer (at its
 * first bound page, if any), a picture or attached PDF in a new tab, anything else is saved.
 */
@Injectable({ providedIn: 'root' })
export class MaterialOpener {
  private readonly homework = inject(HomeworkApi);
  private readonly textbooks = inject(TextbooksApi);
  private readonly opener = inject(FileOpener);
  private readonly router = inject(Router);

  /** Loads the teacher's file for in-portal audio/video playback in `TextbookList`. */
  readonly mediaLoader = (textbook: BoundTextbook): Observable<Blob> =>
    this.textbooks.file(textbook.textbookId);

  textbook(textbook: BoundTextbook, options?: { readonly newTab?: boolean }): void {
    if (textbook.format === 'PDF') {
      const page = firstPage(textbook.pages);
      const queryParams = page === null ? {} : { page };
      if (options?.newTab === true) {
        const tree = this.router.createUrlTree(['/teacher/textbooks', textbook.textbookId], {
          queryParams,
        });
        window.open(this.router.serializeUrl(tree), '_blank', 'noopener');
      } else {
        void this.router.navigate(['/teacher/textbooks', textbook.textbookId], { queryParams });
      }
      return;
    }
    this.opener.open(
      this.textbooks.file(textbook.textbookId),
      textbook.format !== 'DOCUMENT',
      (blob) => boundTextbookFilename({ ...textbook, pages: null }, blob.type),
      firstPage(textbook.pages),
    );
  }

  file(file: Attachment): void {
    this.opener.open(
      this.homework.teacherFile(file.id),
      isShowable(file.contentType),
      () => file.filename,
    );
  }
}
