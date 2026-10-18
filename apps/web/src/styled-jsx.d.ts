import 'react';

// Allow the styled-jsx `<style jsx>` attribute with the React 19 typings.
declare module 'react' {
  interface StyleHTMLAttributes<T> {
    jsx?: boolean;
    global?: boolean;
  }
}
