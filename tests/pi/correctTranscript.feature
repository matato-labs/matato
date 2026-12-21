@transcriptCorrection
Feature: Cancel transcript correction
  Scenario: Cancellation does not wait for a Pi wrapper's descendants
    Given a Pi wrapper has started a worker that inherits its output
    When I cancel transcript correction
    Then correction reports cancellation before the worker closes its output
