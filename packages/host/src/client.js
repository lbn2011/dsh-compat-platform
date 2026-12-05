window.__ModuleLoader__.load({
	id: 'dsh-compat-diagnostics-ui',
	factory: (require) => {
		var module = { exports: {} }
		var exports = module.exports
		Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

		var react = require('react')

		// The sidebar and Settings frame the same host-rendered workbench.
		var NS = 'compat-diagnostics'
		var PAGE_URL = '/compat-diagnostics'

		/** Client services this plugin needs before it can register anything. */
		var inject = ['slots']

		/** The section body: one iframe pointing at the host route. */
		function Panel() {
			return react.createElement('iframe', {
				src: PAGE_URL,
				title: '插件工作台',
				loading: 'lazy',
				referrerPolicy: 'no-referrer',
				style: {
					width: '100%',
					minHeight: '34rem',
					height: '100%',
					border: '0',
					borderRadius: '10px',
					background: '#ffffff'
				}
			})
		}

		/** Register the settings section. */
		function apply(ctx) {
			ctx.slots.inject('settings.section', function () {
				return ctx.slots.register(
					{
						name: 'settings.section',
						id: 'compat-diagnostics',
						order: 200,
						label: function () {
							return '\u517c\u5bb9\u6027\u8bca\u65ad'
						}
					},
					Panel
				)
			})
			ctx.slots.inject('main', function () {
				return ctx.slots.register({ name: 'main', key: NS }, Panel)
			})
			ctx.slots.inject('sidebar.panellist', function () {
				return ctx.slots.register({ name: 'sidebar.panellist', id: NS, label: '插件工作台', order: 200 }, function Icon() {
					return react.createElement('span', { 'aria-hidden': true }, '▦')
				})
			})
		}

		exports.NS = NS
		exports.PAGE_URL = PAGE_URL
		exports.inject = inject
		exports.Panel = Panel
		exports.apply = apply
		return module.exports
	}
})
