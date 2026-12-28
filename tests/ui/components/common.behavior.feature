@behavior @dom @interaction
Feature: Clipboard fallback

  Scenario Outline: I copy a secret with clipboard access <case>
    When I copy a secret with clipboard access "<case>"
    Then the secret is copied to the browser clipboard

    Examples:
      | case      |
      | available |
      | missing   |
      | denied    |

  Scenario: Reports failed local copying without leaving a temporary field
    When the local clipboard fallback fails
    Then Matato reports failed local copying without leaving a temporary field
