@behavior @backend
Feature: Events

  Scenario: HTTP turns stream to WebSocket subscribers and reconnect restores the same history
    When I reconnect to a live HTTP turn over WebSocket
    Then HTTP turns stream to WebSocket subscribers and reconnect restores the same history

  Scenario: WebSocket reads reject commands malformed binary and oversized payloads without starting Pi
    When a WebSocket reader submits invalid frames
    Then WebSocket reads reject commands malformed binary and oversized payloads without starting Pi
