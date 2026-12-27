/** Application binding for a native Eve Board extension. The extension remains
 * independently discoverable by Eve. */
export interface BoardAgentRuntime {
  readonly wakePath: `/eve/v1/${string}`;
}
