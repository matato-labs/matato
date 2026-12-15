Feature: Test bed startup diagnostics
  Background:
    Given the test bed CLI times out during startup

  Scenario: Successful cleanup preserves the startup error
    Given the test bed CLI can stop normally
    When I start the test bed
    Then the test bed reports the original startup error

  Scenario: Failed cleanup preserves both errors
    Given the test bed CLI fails to stop
    When I start the test bed
    Then the test bed reports the startup and cleanup errors in order
