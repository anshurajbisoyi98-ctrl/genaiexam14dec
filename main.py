"""Ask your own questions in the terminal. Type exit or quit to stop."""

from rag import answer


def main():
    print("Classical Philosophy & Statecraft Text Explorer (type 'exit' to stop)")
    while True:
        question = input("\nYou: ").strip()
        if question.lower() in ("exit", "quit"):
            break
        if not question:
            continue
        try:
            result = answer(question)
        except Exception as error:
            print(f"Error: {error}")
            continue
        print(f"Answer : {result['answer']}")
        print(f"Sources: {', '.join(result['sources']) or 'none'}")


if __name__ == "__main__":
    main()
