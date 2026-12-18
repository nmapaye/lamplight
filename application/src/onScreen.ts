// Whether a view has come into the window, so photos are read from the server only once they
// can be seen. Scroll views report their scrolling here (reportScroll); each view still waiting
// then measures where it is.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Dimensions, type ViewInstance } from 'react-native';

const waiting = new Set<() => void>();

/** For a scroll view's onScroll: views waiting to be seen check whether they are now. */
export function reportScroll() {
  waiting.forEach((check) => check());
}

/** Put `ref` and `onLayout` on a view; `seen` turns true once it has been in the window. */
export function useOnScreen() {
  const ref = useRef<ViewInstance>(null);
  const [seen, setSeen] = useState(false);
  const check = useCallback(() => {
    ref.current?.measureInWindow((_x, y, _width, height) => {
      if (height > 0 && y < Dimensions.get('window').height && y + height > 0) setSeen(true);
    });
  }, []);
  useEffect(() => {
    if (seen) return;
    waiting.add(check);
    return () => {
      waiting.delete(check);
    };
  }, [seen, check]);
  return { ref, onLayout: check, seen };
}
