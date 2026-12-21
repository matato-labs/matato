@codexTransport
Feature: Codex app-server transport
  Scenario: Discover visible Codex models across pages
    Given a Codex transport with a local app-server
    When I discover the Codex model catalog
    Then the catalog contains both visible models with bare IDs
    And the initialized server receives only the intended bridge credential

  Scenario: A server request cannot authorize a command or resolve a client request
    Given a Codex transport with a local app-server
    When the server requests approval and answers two calls in reverse order
    Then the client refuses approval and returns each result to its caller

  Scenario: Stop while a request is pending
    Given a Codex transport with a local app-server
    When I stop the Codex transport with a request in flight
    Then pending and later Codex requests fail without replay

  Scenario: Unexpected server exit
    Given a Codex transport with a local app-server
    When the app-server exits during a Codex request
    Then the Codex transport reports one failure and rejects outstanding calls

  Scenario: App-server errors do not disclose the bridge credential
    Given a Codex transport with a local app-server
    When the Codex server returns an error containing the bridge credential
    Then the Codex request fails with the credential redacted
