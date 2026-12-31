import { defineConfig } from '@lesomnus/nox-studio'

// `npm run studio` in `ts/`: the views on example values, and the pages on a
// running loft (docs/dev/studio.md).
export default defineConfig({
	screens: ['src/app/*.view.tsx', 'src/components/*.view.tsx', 'src/pages/*.view.tsx', 'src/pages/*/**/*.tsx'],
	screen: 'src/pages/dashboard/dashboard.view.tsx',
	setup: 'studio/setup.tsx',
})
