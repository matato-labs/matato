Feature: Pi child process environment
  Scenario: Only the host can supply bridge credentials and browser overrides are removed
    Given the parent environment contains
      | PATH                          | /test/bin                |
      | WEB_APP_URL                   | http://untrusted.invalid |
      | MATATO_PI_BRIDGE_TOKEN        | inherited-token          |
      | MATATO_PI_SESSION_ID          | inherited-session        |
      | MATATO_PI_BROWSER_EXECUTABLE  | /untrusted/browser       |
      | MATATO_PI_BROWSER_CDP_ENDPOINT | http://untrusted.invalid |
      | PLAYWRIGHT_MCP_CDP_ENDPOINT   | http://untrusted.invalid |
      | PLAYWRIGHT_MCP_HEADLESS       | false                    |
    When the host prepares a Pi child with these bridge settings
      | WEB_APP_URL                  | http://127.0.0.1:43123  |
      | MATATO_PI_BRIDGE_TOKEN       | issued-token            |
      | MATATO_PI_SESSION_ID         | issued-session          |
      | MATATO_PI_BROWSER_EXECUTABLE | /also-untrusted/browser |
    Then the Pi child receives exactly
      | PATH                   | /test/bin              |
      | WEB_APP_URL            | http://127.0.0.1:43123 |
      | MATATO_PI_BRIDGE_TOKEN | issued-token           |
      | MATATO_PI_SESSION_ID   | issued-session         |
