@behavior @dom @interaction
Feature: Mermaid rendering

  Scenario: Renders Mermaid fences lazily with strict security and keeps copyable source
    When I display and copy a Mermaid fence
    Then Matato renders Mermaid fences lazily with strict security and keeps copyable source

  Scenario: Keeps invalid diagram source visible and reports the failure
    When Mermaid rejects the diagram source
    Then Matato keeps invalid diagram source visible and reports the failure

  Scenario: Does not render ordinary fences or inline code as diagrams
    When I display ordinary code alongside inline code
    Then Matato does not render ordinary fences or inline code as diagrams

  Scenario: Ignores stale diagram results when streamed source changes
    When streamed source changes while a diagram is rendering
    Then Matato ignores stale diagram results when streamed source changes

  Scenario: Skips diagram work cancelled before the renderer becomes ready
    When a diagram unmounts before its renderer loads
    Then Matato skips diagram work cancelled before the renderer becomes ready

  Scenario: Keeps simultaneous diagrams separate and ignores completion after unmount
    When multiple diagrams finish out of order
    Then Matato keeps simultaneous diagrams separate and ignores completion after unmount

  Scenario: Routes streamed partial fences to diagrams and returns to plain text when replaced
    When a streamed diagram becomes ordinary text
    Then Matato routes streamed partial fences to diagrams and returns to plain text when replaced
