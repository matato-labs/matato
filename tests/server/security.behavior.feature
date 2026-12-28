@behavior
Feature: Security

  @backend
  Scenario: Loopback Hosts require the listening port and receive browser security headers
    When I request the backend using different loopback hosts
    Then loopback Hosts require the listening port and receive browser security headers

  @backend
  Scenario: HTTP and WebSocket ingress reject foreign Origins and cross-site requests
    When I make cross-site HTTP and WebSocket requests
    Then HTTP and WebSocket ingress reject foreign Origins and cross-site requests

  @backend
  Scenario: Browser deep links load the shell, while missing API and asset URLs stay errors
    When I request deep links and missing resources
    Then browser deep links load the shell, while missing API and asset URLs stay errors

  @isolated
  Scenario: Configured external ingress allows only the exact proxy Host and HTTPS Origin
    When I connect from a configured proxy
    Then configured external ingress allows only the exact proxy Host and HTTPS Origin
