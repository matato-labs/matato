@chromiumSandboxAdapter
Feature: Chromium sandbox verification
  Scenario: A verified browser opens without CPU-based 3D rendering
    Given Chromium reports all required sandbox protections
    When the sandbox browser starts
    Then the verified Chromium context opens on a blank page
    And Chromium uses its sandbox and disables software rendering

  Scenario Outline: Reject Chromium without <protection>
    Given Chromium omits "<protection>" from its sandbox report
    When the sandbox browser starts
    Then sandbox verification fails
    And the rejected Chromium context closes once

    Examples:
      | protection          |
      | Layer 1 Sandbox     |
      | PID namespaces      |
      | Network namespaces  |
      | Seccomp-BPF sandbox |

  Scenario: Missing host prerequisites prevent launch
    Given a required sandbox host file is inaccessible
    When the sandbox browser starts
    Then the sandbox reports the Linux host requirements
    And Chromium never launches

  Scenario: A private launch error is sanitized without retry or fallback
    Given Chromium launch fails with private details
    When the sandbox browser starts
    Then the sandbox reports only a generic launch error
    And Chromium launch was attempted only once
