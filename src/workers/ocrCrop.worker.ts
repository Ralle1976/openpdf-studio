let sheet: ImageBitmap | null = null;

interface Call {
  id: string;
  kind: 'init' | 'crop';
  bytes?: ArrayBuffer;
  rect?: { x: number; y: number; width: number; height: number };
}

const scope = self as unknown as {
  onmessage: ((event: { data: Call }) => void) | null;
  postMessage: (message: object, transfer?: Transferable[]) => void;
};

scope.onmessage = async ({ data }) => {
  try {
    if (data.kind === 'init') {
      sheet?.close();
      sheet = await createImageBitmap(new Blob([data.bytes!]));
      scope.postMessage({ id: data.id, ok: true });
      return;
    }
    if (!sheet || !data.rect) throw new Error('The crop worker has no decoded page.');
    const { rect } = data;
    const width = Math.max(1, Math.ceil(rect.width));
    const height = Math.max(1, Math.ceil(rect.height));
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The proof could not draw on its canvas.');
    context.drawImage(sheet, rect.x, rect.y, rect.width, rect.height, 0, 0, width, height);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const bytes = await blob.arrayBuffer();
    scope.postMessage({ id: data.id, ok: true, bytes, width, height }, [bytes]);
  } catch (error) {
    scope.postMessage({
      id: data.id,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
