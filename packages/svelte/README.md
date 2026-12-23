# @loidolt/theme-svelte

Accessible Svelte 5 components and state helpers for the Loidolt design system.

```sh
npm install @loidolt/theme-svelte
```

Import the global styles once:

```css
@import '@loidolt/theme-svelte/styles.css';
```

Then import components from the package barrel:

```svelte
<script>
  import { Button, Field, Input } from '@loidolt/theme-svelte';
</script>
```

`hls.js` is an optional peer dependency, needed only to play HLS (`.m3u8`) streams outside
Safari. Install it and register it once:

```ts
import { setHlsLoader } from '@loidolt/theme-svelte';

setHlsLoader(() => import('hls.js').then((module) => module.default));
```

`three` is an optional peer dependency too, needed only by `ModelViewer`. Install it and register
the parts it uses:

```ts
import { setThreeLoader } from '@loidolt/theme-svelte';

setThreeLoader(async () => {
  const [THREE, { GLTFLoader }, { OrbitControls }, { RoomEnvironment }] = await Promise.all([
    import('three'),
    import('three/examples/jsm/loaders/GLTFLoader.js'),
    import('three/examples/jsm/controls/OrbitControls.js'),
    import('three/examples/jsm/environments/RoomEnvironment.js'),
  ]);
  return { THREE, GLTFLoader, OrbitControls, RoomEnvironment };
});
```

See the [design-system documentation](https://theme.loidolt.space) for every component.
