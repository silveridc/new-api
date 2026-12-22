/*
Copyright (C) 2025 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/

import { useRef, useState } from 'react';
import { Button, Modal } from '@douyinfe/semi-ui';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { useTranslation } from 'react-i18next';
import NoticeRichContent, {
  noticeHtmlPolicy,
} from '../common/NoticeRichContent';
import { semiNoticeExtensions } from './NoticeSemiExtensions';
import './NoticeVisualEditor.css';

const extensions = [
  StarterKit.configure({
    heading: { levels: [2, 3] },
    link: { openOnClick: false },
  }),
  ...semiNoticeExtensions,
];

type NoticeVisualEditorProps = {
  source: string;
  onApply: (html: string) => void;
  onCancel: () => void;
};

export default function NoticeVisualEditor({
  source,
  onApply,
  onCancel,
}: NoticeVisualEditorProps) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [initialHtml] = useState(() =>
    DOMPurify.sanitize(
      marked.parse(source, { async: false }),
      noticeHtmlPolicy,
    ),
  );
  const originalDoc = useRef<
    NonNullable<ReturnType<typeof useEditor>>['state']['doc'] | null
  >(null);
  const [changed, setChanged] = useState(false);
  const editor = useEditor({
    extensions,
    content: initialHtml,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': t('公告'),
      },
      transformPastedHTML: (html) => DOMPurify.sanitize(html, noticeHtmlPolicy),
    },
    onUpdate: ({ editor, transaction }) => {
      originalDoc.current ??= transaction.before;
      setChanged(!originalDoc.current.eq(editor.state.doc));
    },
  });
  const state = useEditorState({
    editor,
    selector: ({ editor }) =>
      editor && {
        heading2: editor.isActive('heading', { level: 2 }),
        heading3: editor.isActive('heading', { level: 3 }),
        bold: editor.isActive('bold'),
        italic: editor.isActive('italic'),
        bulletList: editor.isActive('bulletList'),
        orderedList: editor.isActive('orderedList'),
        blockquote: editor.isActive('blockquote'),
        undo: editor.can().undo(),
        redo: editor.can().redo(),
      },
  });
  const actions =
    editor && state
      ? [
          {
            label: t('noticeEditor.heading2'),
            pressed: state.heading2,
            run: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
          },
          {
            label: t('noticeEditor.heading3'),
            pressed: state.heading3,
            run: () => editor.chain().focus().toggleHeading({ level: 3 }).run(),
          },
          {
            label: t('noticeEditor.bold'),
            pressed: state.bold,
            run: () => editor.chain().focus().toggleBold().run(),
          },
          {
            label: t('noticeEditor.italic'),
            pressed: state.italic,
            run: () => editor.chain().focus().toggleItalic().run(),
          },
          {
            label: t('noticeEditor.bulletList'),
            pressed: state.bulletList,
            run: () => editor.chain().focus().toggleBulletList().run(),
          },
          {
            label: t('noticeEditor.orderedList'),
            pressed: state.orderedList,
            run: () => editor.chain().focus().toggleOrderedList().run(),
          },
          {
            label: t('noticeEditor.quote'),
            pressed: state.blockquote,
            run: () => editor.chain().focus().toggleBlockquote().run(),
          },
          {
            label: t('noticeEditor.undo'),
            disabled: !state.undo,
            run: () => editor.chain().focus().undo().run(),
          },
          {
            label: t('noticeEditor.redo'),
            disabled: !state.redo,
            run: () => editor.chain().focus().redo().run(),
          },
        ]
      : [];

  const semiActions = editor
    ? [
        {
          label: t('noticeEditor.semi.banner'),
          run: () =>
            editor
              .chain()
              .focus()
              .insertContent({
                type: 'semiBanner',
                attrs: {
                  type: 'info',
                  title: t('noticeEditor.semi.bannerDefaultTitle'),
                },
                content: [
                  {
                    type: 'paragraph',
                    content: [
                      {
                        type: 'text',
                        text: t('noticeEditor.semi.bannerDefaultBody'),
                      },
                    ],
                  },
                ],
              })
              .run(),
        },
        {
          label: t('noticeEditor.semi.card'),
          run: () =>
            editor
              .chain()
              .focus()
              .insertContent({
                type: 'semiCard',
                attrs: {
                  title: t('noticeEditor.semi.cardDefaultTitle'),
                },
                content: [
                  {
                    type: 'paragraph',
                    content: [
                      {
                        type: 'text',
                        text: t('noticeEditor.semi.cardDefaultBody'),
                      },
                    ],
                  },
                ],
              })
              .run(),
        },
        {
          label: t('noticeEditor.semi.tag'),
          run: () =>
            editor
              .chain()
              .focus()
              .insertContent({
                type: 'semiTag',
                attrs: {
                  text: t('noticeEditor.semi.tagDefault'),
                  color: 'blue',
                  variant: 'light',
                },
              })
              .run(),
        },
        {
          label: t('noticeEditor.semi.button'),
          run: () =>
            editor
              .chain()
              .focus()
              .insertContent({
                type: 'semiButton',
                attrs: {
                  text: t('noticeEditor.semi.buttonDefault'),
                  href: '',
                  buttonType: 'primary',
                  theme: 'solid',
                },
              })
              .run(),
        },
        {
          label: t('noticeEditor.semi.divider'),
          run: () =>
            editor
              .chain()
              .focus()
              .insertContent({
                type: 'semiDivider',
                attrs: { text: '' },
              })
              .run(),
        },
      ]
    : [];

  const previewHtml =
    mode === 'preview'
      ? DOMPurify.sanitize(
          editor ? editor.getHTML() : initialHtml,
          noticeHtmlPolicy,
        )
      : '';

  return (
    <Modal
      visible
      size='large'
      title={t('noticeEditor.title')}
      cancelText={t('取消')}
      okText={t('应用')}
      cancelButtonProps={{ 'aria-label': t('取消') }}
      okButtonProps={{ disabled: !changed, 'aria-label': t('应用') }}
      onCancel={onCancel}
      onOk={() => {
        if (!editor || !changed) return;
        const doc = editor.state.doc;
        const isDocEmpty =
          doc.childCount === 1 &&
          doc.firstChild?.type.name === 'paragraph' &&
          doc.firstChild.childCount === 0;
        onApply(
          isDocEmpty
            ? ''
            : DOMPurify.sanitize(editor.getHTML(), noticeHtmlPolicy),
        );
      }}
    >
      <div className='notice-visual-header'>
        <p className='notice-visual-hint'>{t('noticeEditor.hint')}</p>
        <div
          className='notice-visual-mode-switch'
          role='group'
          aria-label={t('noticeEditor.title')}
        >
          <Button
            size='small'
            theme={mode === 'edit' ? 'light' : 'borderless'}
            aria-pressed={mode === 'edit'}
            onClick={() => setMode('edit')}
          >
            {t('noticeEditor.modeEdit')}
          </Button>
          <Button
            size='small'
            theme={mode === 'preview' ? 'light' : 'borderless'}
            aria-pressed={mode === 'preview'}
            onClick={() => setMode('preview')}
          >
            {t('noticeEditor.modePreview')}
          </Button>
        </div>
      </div>
      <div className='notice-visual-editor'>
        <div className={mode === 'preview' ? 'hidden' : undefined}>
          <div
            className='notice-visual-toolbar'
            role='group'
            aria-label={t('noticeEditor.toolbar')}
          >
            {actions.map(({ label, pressed, disabled, run }) => (
              <Button
                key={label}
                size='small'
                theme={pressed ? 'light' : 'borderless'}
                aria-pressed={pressed}
                disabled={disabled}
                onMouseDown={(event) => event.preventDefault()}
                onClick={run}
              >
                {label}
              </Button>
            ))}
          </div>
          <div
            className='notice-visual-toolbar notice-visual-toolbar-semi'
            role='group'
            aria-label={t('noticeEditor.semiToolbar')}
          >
            <span className='notice-visual-toolbar-label'>
              {t('noticeEditor.semiToolbar')}
            </span>
            {semiActions.map(({ label, run }) => (
              <Button
                key={label}
                size='small'
                theme='light'
                type='tertiary'
                onMouseDown={(event) => event.preventDefault()}
                onClick={run}
              >
                {label}
              </Button>
            ))}
          </div>
          <EditorContent editor={editor} className='notice-visual-content' />
        </div>
        {mode === 'preview' ? (
          <NoticeRichContent
            html={previewHtml}
            className='notice-visual-preview notice-rich-content'
          />
        ) : null}
      </div>
    </Modal>
  );
}
