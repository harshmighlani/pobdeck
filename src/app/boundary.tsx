import { Component, type ReactNode } from 'react'

/** Keeps a fault in one widget or page from emptying the whole deck. */
export class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="grid justify-items-start gap-2" role="alert">
        <p>Something went wrong here. The rest of the deck still works.</p>
        <button
          type="button"
          className="pds-button pds-button-sm"
          onClick={() => this.setState({ failed: false })}
        >
          Try again
        </button>
      </div>
    )
  }
}
