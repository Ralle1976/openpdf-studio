// jsdom lays nothing out, so it has no scrollIntoView. The canvas and the rail
// ask the browser to bring a page into view; a test that cares about the call
// replaces this with a spy.
if (typeof Element !== 'undefined' && Element.prototype.scrollIntoView === undefined) {
  Element.prototype.scrollIntoView = function scrollIntoView() {
    return undefined;
  };
}
